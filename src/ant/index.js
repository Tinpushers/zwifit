'use strict';

/**
 * ANT+ broadcaster. Uses a Garmin USB2 or USB-m (USB3) ANT+ stick to send the
 * machine's speed and cadence as a footpod or bike sensor, as chosen in
 * settings. Follows setting changes without a restart, and waits for a stick
 * to be plugged in if there isn't one.
 */
const bus = require('../lib/bus');
const settings = require('../settings');
const machine = require('../machine');
const { cadenceFromSpeed } = require('../bluetooth/rsc');
const { PROFILES, RF_FREQUENCY, createEncoder } = require('./profiles');

const CHANNEL = 0;
const TRANSMISSION_TYPE = 1;

const state = {
	available: false,
	stickConnected: false,
	profile: 'off',
	deviceId: null,
	broadcasting: false
};

let Ant = null;
let stick = null;
let openTokens = [];
let timer = null;
let encoder = null;

module.exports = { state, start, stop };

function start() {
	bus.on('settingsChanged', keys => {
		if (keys.some(k => ['antProfile', 'antDeviceId', 'wheelCircumference'].includes(k))) {
			reconfigure();
		}
	});
	reconfigure();
}

function stop() {
	closeChannel();
	openTokens.forEach(t => t.cancel());
	openTokens = [];
	if (stick) {
		try {
			stick.close();
		}
		catch {
			// Already closed.
		}
		stick = null;
	}
	state.stickConnected = false;
}

function reconfigure() {
	const profile = settings.values.antProfile;
	closeChannel();
	state.profile = profile;
	if (profile === 'off' || !PROFILES[profile]) {
		return;
	}
	if (!loadLibrary()) {
		return;
	}
	if (state.stickConnected) {
		openChannel();
	}
	else if (!stick && !openTokens.length) {
		connectStick();
	}
}

function loadLibrary() {
	if (Ant) {
		return true;
	}
	try {
		// The package's main file only exports sensors; the sticks and the
		// message builders we need for transmitting live in build/ant.
		Ant = require('ant-plus/build/ant');
		state.available = true;
		return true;
	}
	catch (err) {
		console.warn(`ANT+: library not available (${err.message.split('\n')[0]}). Run npm install on a computer with USB support.`);
		return false;
	}
}

/** Waits for either kind of Garmin stick; the first one found wins. */
function connectStick() {
	console.log('ANT+: looking for a USB stick...');
	for (const Stick of [Ant.GarminStick3, Ant.GarminStick2].filter(Boolean)) {
		const candidate = new Stick();
		candidate.on('startup', () => {
			stick = stick || candidate;
			state.stickConnected = true;
			console.log(`ANT+: stick ready (${candidate.maxChannels} channels).`);
			// This runs inside a USB callback, where a thrown error would only
			// surface as a vague Node-API warning, so catch and log it here.
			try {
				openChannel();
			}
			catch (err) {
				state.broadcasting = false;
				console.error('ANT+: could not open the broadcast channel:', err.stack || err);
			}
		});
		candidate.on('shutdown', () => {
			console.log('ANT+: stick shut down.');
			state.stickConnected = false;
			state.broadcasting = false;
		});
		let token;
		try {
			token = candidate.openAsync(err => {
				if (err) {
					// Cancelled when the other kind of stick was found, or on shutdown.
					if (String(err.message || err) !== 'Canceled') {
						console.error('ANT+: could not open stick:', err.message || err);
					}
					return;
				}
				stick = candidate;
				// Stop waiting for the other kind.
				openTokens.filter(t => t !== token).forEach(t => t.cancel());
				openTokens = [];
			});
			openTokens.push(token);
		}
		catch (err) {
			console.error('ANT+: USB error:', err.message || err);
		}
	}
}

function openChannel() {
	const profile = PROFILES[settings.values.antProfile];
	if (!stick || !profile) {
		return;
	}
	const deviceId = settings.values.antDeviceId;
	send(Ant.Messages.assignChannel(CHANNEL, 'transmit'));
	send(Ant.Messages.setDevice(CHANNEL, deviceId, profile.deviceType, TRANSMISSION_TYPE));
	send(Ant.Messages.setFrequency(CHANNEL, RF_FREQUENCY));
	send(Ant.Messages.setPeriod(CHANNEL, profile.period));
	send(Ant.Messages.openChannel(CHANNEL));

	encoder = createEncoder(settings.values.antProfile, { wheelCircumference: settings.values.wheelCircumference });
	state.deviceId = deviceId;
	state.broadcasting = true;
	// Send one message per channel period (period is in 1/32768 s).
	timer = setInterval(broadcast, profile.period * 1000 / 32768);
	console.log(`ANT+: broadcasting as ${profile.label}, device ID ${deviceId}.`);
}

function closeChannel() {
	if (timer) {
		clearInterval(timer);
		timer = null;
	}
	if (stick && state.broadcasting) {
		try {
			send(Ant.Messages.closeChannel(CHANNEL));
			send(Ant.Messages.unassignChannel(CHANNEL));
		}
		catch (err) {
			console.error('ANT+:', err.message || err);
		}
	}
	encoder = null;
	state.broadcasting = false;
}

function broadcast() {
	if (!encoder || !stick) {
		return;
	}
	const s = settings.values;
	const r = machine.ramped;
	const kph = r.kph;
	let cadence = r.cadence * s.cadenceMultiplier;
	if (encoder.profile === 'sdm') {
		// Footpods report strides per minute (two steps per stride).
		const stepsPerMinute = cadence > 0 ? cadence : cadenceFromSpeed(kph, s.stepLength);
		cadence = stepsPerMinute / 2;
	}
	const payload = encoder.next({ kph, cadence }, process.uptime());
	send(Ant.Messages.broadcastData(CHANNEL, [...payload]));
}

/**
 * Writes a message to the stick. ant-plus computes the checksum as
 * (checksum ^ byte) % 0xFF, which turns a true checksum of 0xFF into 0x00,
 * so the stick would reject about 1 in 256 messages. Recompute it properly.
 */
function send(message) {
	stick.write(fixChecksum(message));
}

function fixChecksum(message) {
	let checksum = 0;
	for (let i = 0; i < message.length - 1; i++) {
		checksum ^= message[i];
	}
	message[message.length - 1] = checksum;
	return message;
}

module.exports._private = { fixChecksum };
