'use strict';

/**
 * The web UI and its socket.io API.
 *
 * Messages are { event, data } objects on the 'message' channel:
 *  server -> browser: 'current', 'readSettings', 'readRoutes'
 *  browser -> server: 'control', 'writeSettings', 'writeRoutes', 'restart'
 */
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');
const bus = require('../lib/bus');
const settings = require('../settings');
const machine = require('../machine');
const yamlStore = require('../lib/yamlStore');
const debug = require('../lib/debugLog');
const { PROFILES } = require('../ant/profiles');

const PORT = Number(process.env.PORT) || 1337;
const routesStore = yamlStore(path.join(__dirname, '..', '..', 'routes.conf'), { version: 1, list: [] });

// Settings changed since start that need a restart to take effect.
const pendingRestart = new Set();

module.exports = { start };

/**
 * @param parts { bluetooth, ant, ifit } modules, each with a `state` object.
 * @param restart called when the UI asks for a restart.
 */
function start(parts, restart) {
	const app = express();
	const server = http.createServer(app);
	const io = new Server(server);
	let routes = (routesStore.read().list || []).filter(Boolean);

	app.use(express.static(path.join(__dirname, '..', '..', 'web')));

	const current = () => ({
		machine: machine.current,
		machineType: settings.values.machineType,
		deviceName: settings.deviceName(),
		ifit: { ...parts.ifit.state, ble: settings.values.ble },
		bluetooth: parts.bluetooth.state,
		ant: parts.ant.state,
		antProfiles: Object.fromEntries(Object.entries(PROFILES).map(([k, p]) => [k, p.label])),
		restartNeeded: [...pendingRestart],
		debug: debug.enabled()
	});
	const send = (target, event, data) => target.emit('message', { event, data });

	io.on('connection', socket => {
		send(socket, 'current', current());
		send(socket, 'readSettings', settings.toJSON());
		send(socket, 'readRoutes', routes);
		send(socket, 'readDebugLog', debug.entries());

		socket.on('message', raw => {
			const msg = typeof raw === 'string' ? safeParse(raw) : raw;
			switch (msg && msg.event) {
				case 'control':
					debug.log('web', 'Control from the web UI', msg.data);
					bus.emit('controlRequested', msg.data || {});
					break;
				case 'clearDebugLog':
					debug.clear();
					send(io, 'readDebugLog', []);
					break;
				case 'writeSettings': {
					const changed = settings.update(msg.data);
					changed.filter(k => settings.NEEDS_RESTART.includes(k)).forEach(k => pendingRestart.add(k));
					send(io, 'readSettings', settings.toJSON());
					send(io, 'current', current());
					break;
				}
				case 'writeRoutes':
					routes = Array.isArray(msg.data) ? msg.data.filter(Boolean) : [];
					routesStore.write({ version: 1, list: routes });
					send(io, 'readRoutes', routes);
					break;
				case 'restart':
					console.log('API: restart requested from the web UI.');
					restart();
					break;
				default:
					console.log('API: unexpected message', msg);
			}
		});
	});

	// Push the live state to every browser once a second, and on changes.
	setInterval(() => send(io, 'current', current()), 1000);
	bus.on('changeReceived', changes => send(io, 'change', changes));
	bus.on('debugLog', entry => send(io, 'debugLog', entry));

	server.listen(PORT, () => console.log(`Web UI: http://localhost:${PORT}/`));
	return server;
}

function safeParse(text) {
	try {
		return JSON.parse(text);
	}
	catch {
		return null;
	}
}
