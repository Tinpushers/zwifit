'use strict';

/**
 * Talks to an iFit console over WiFi. The console runs a websocket server at
 * ws://<ip>/control that streams values such as { "values": { "KPH": "8.0", "Incline": "2" } }
 * and accepts { "type": "set", "values": { ... } } to change them.
 */
const net = require('node:net');
const WebSocket = require('ws');
const bus = require('../lib/bus');
const settings = require('../settings');
const debug = require('../lib/debugLog');
const { parseValues, controlMessage } = require('./parse');

// Values whose changes are worth a debug log line.
const WATCHED = ['KPH', 'MPH', 'Incline', 'Resistance'];

const RECONNECT_MS = 10 * 1000;
// An idle console sends one update when we connect and then nothing at all,
// so silence alone doesn't mean it has gone. After this long without data we
// check that the console still accepts connections (a switched-off one
// won't), and only drop the link if it doesn't.
const WATCHDOG_MS = 10 * 1000;
const PROBE_TIMEOUT_MS = 4 * 1000;
const SCAN_TIMEOUT_MS = 5 * 1000;

const state = {
	connected: false,
	ip: null,
	scanning: false,
	// The latest raw values from the console, for the web UI.
	values: {}
};

let socket = null;
let watchdog = null;
let retryTimer = null;
let onDisconnect = null;
let stopped = false;

module.exports = { state, connect, disconnect, _private: { reachable } };

function connect(disconnectHook) {
	onDisconnect = disconnectHook || null;
	stopped = false;
	bus.on('controlRequested', sendControl);
	bus.on('settingsChanged', keys => {
		if (keys.includes('ip')) {
			console.log('iFit: IP address changed, reconnecting.');
			drop();
		}
	});
	ensureConnected();
	retryTimer = setInterval(ensureConnected, RECONNECT_MS);
}

function disconnect() {
	stopped = true;
	clearInterval(retryTimer);
	drop();
}

async function ensureConnected() {
	if (stopped || socket || state.scanning) {
		return;
	}
	if (settings.values.ip) {
		open(settings.values.ip);
		return;
	}
	const ip = await scan();
	if (ip && !socket && !stopped) {
		settings.update({ lastIP: ip });
		open(ip);
	}
}

function open(ip) {
	console.log(`iFit: connecting to ${ip}...`);
	const ws = new WebSocket(`ws://${ip}/control`, { handshakeTimeout: SCAN_TIMEOUT_MS });
	socket = ws;
	state.ip = ip;

	ws.on('open', () => {
		console.log('iFit: connected.');
		state.connected = true;
		feedWatchdog();
	});
	ws.on('message', data => {
		feedWatchdog();
		handleMessage(data.toString());
	});
	ws.on('error', err => {
		console.error(`iFit: ${err.message}`);
	});
	ws.on('close', () => {
		if (socket === ws) {
			closed();
		}
	});
}

function handleMessage(text) {
	let parsed;
	try {
		parsed = JSON.parse(text);
	}
	catch {
		return;
	}
	const values = parsed && (parsed.values || parsed);
	if (!values || typeof values !== 'object') {
		return;
	}
	if (debug.enabled()) {
		const changed = WATCHED.filter(k => values[k] !== undefined && String(values[k]) !== String(state.values[k]));
		if (changed.length) {
			debug.log('ifit', `Machine reports ${changed.map(k => `${k} ${values[k]}`).join(', ')}`);
		}
	}
	Object.assign(state.values, values);
	const changes = parseValues(values, settings.values);
	if (Object.keys(changes).length) {
		bus.emit('changeReceived', changes);
	}
}

function sendControl(target) {
	const message = controlMessage(target, settings.values);
	if (!socket || socket.readyState !== WebSocket.OPEN) {
		debug.log('ifit', 'Not connected to the machine, so this request was dropped', target);
		return;
	}
	if (message) {
		socket.send(JSON.stringify(message));
		debug.log('ifit', 'Sent to machine', message.values);
	}
}

function feedWatchdog() {
	clearTimeout(watchdog);
	const ws = socket;
	watchdog = setTimeout(async () => {
		if (socket !== ws || !state.ip) {
			return;
		}
		const alive = await reachable(state.ip);
		if (socket !== ws) {
			return;
		}
		if (alive) {
			feedWatchdog();
			return;
		}
		console.log('iFit: the machine stopped answering, the connection looks down.');
		drop();
	}, WATCHDOG_MS);
}

/** Resolves true if something accepts a TCP connection on the console's port 80. */
function reachable(ip, port = 80, timeoutMs = PROBE_TIMEOUT_MS) {
	return new Promise(resolve => {
		const probe = net.connect({ host: ip, port });
		const done = ok => {
			probe.destroy();
			resolve(ok);
		};
		probe.setTimeout(timeoutMs, () => done(false));
		probe.once('connect', () => done(true));
		probe.once('error', () => done(false));
	});
}

/** Closes the current connection; ensureConnected will reconnect. */
function drop() {
	const ws = socket;
	if (ws) {
		closed();
		ws.terminate();
	}
}

function closed() {
	clearTimeout(watchdog);
	const wasConnected = state.connected;
	socket = null;
	state.connected = false;
	if (wasConnected) {
		console.log('iFit: connection closed.');
		if (onDisconnect) {
			onDisconnect();
		}
	}
}

/**
 * Looks for an iFit console on the local network: the last address that
 * worked, then this computer, then every device in the ARP table.
 */
async function scan() {
	state.scanning = true;
	try {
		console.log('iFit: no IP address set, scanning the network...');
		let candidates = [];
		try {
			const find = require('local-devices');
			candidates = (await find()).map(d => d.ip);
		}
		catch (err) {
			console.error('iFit: network scan failed:', err.message);
		}
		candidates = [settings.values.lastIP, '127.0.0.1', '127.0.0.1:8080', ...candidates].filter(Boolean);
		const found = await firstResponding([...new Set(candidates)]);
		if (found) {
			console.log(`iFit: found a console at ${found}.`);
		}
		else {
			console.log('iFit: nothing found, will try again. You can set the IP address on the Settings page.');
		}
		return found;
	}
	finally {
		state.scanning = false;
	}
}

function firstResponding(ips) {
	return new Promise(resolve => {
		let pending = ips.length;
		let done = false;
		if (!pending) {
			resolve(null);
			return;
		}
		for (const ip of ips) {
			probe(ip).then(ok => {
				pending--;
				if (ok && !done) {
					done = true;
					resolve(ip);
				}
				else if (!pending && !done) {
					resolve(null);
				}
			});
		}
	});
}

/** Does this address speak the iFit protocol? */
function probe(ip) {
	return new Promise(resolve => {
		let ws;
		const finish = ok => {
			clearTimeout(timeout);
			if (ws) {
				ws.removeAllListeners();
				ws.on('error', () => {});
				ws.terminate();
			}
			resolve(ok);
		};
		const timeout = setTimeout(() => finish(false), SCAN_TIMEOUT_MS);
		try {
			ws = new WebSocket(`ws://${ip}/control`, { handshakeTimeout: SCAN_TIMEOUT_MS });
		}
		catch {
			finish(false);
			return;
		}
		ws.on('error', () => finish(false));
		ws.on('close', () => finish(false));
		ws.on('message', data => {
			try {
				const parsed = JSON.parse(data.toString());
				const values = parsed.values || parsed;
				finish(values.KPH !== undefined || values.MPH !== undefined);
			}
			catch {
				finish(false);
			}
		});
	});
}
