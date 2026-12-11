'use strict';

const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');
const bus = require('./lib/bus');

const VERSION = 2;

/**
 * Every setting, with its default. The type of each default is also used to
 * coerce values that arrive from the web UI.
 */
const DEFAULTS = Object.freeze({
	version: VERSION,

	// What sort of machine is this? 'treadmill' or 'crossTrainer' (elliptical / stepper).
	machineType: 'treadmill',
	// Bluetooth name. Empty means "pick one from the machine type".
	deviceName: '',
	metric: false,

	// iFit connection. WiFi (websocket) unless ble is true.
	ip: '',
	lastIP: '',
	ble: false,
	bleCode: null,
	bleActivation: null,
	bleDetails: null,
	bleServices: null,
	bleAdvertisingData: null,
	bleScanData: null,
	bleDeviceName: null,
	// Exit with code 99 when iFit disconnects (lets a service manager restart or power off the Pi).
	shutdownOnDisconnect: false,

	// Adjustments applied to the speed iFit reports.
	speedOffset: 0,
	speedMultiplier: 1,
	// Multiplier from iFit's cadence/RPM to the cadence we broadcast.
	cadenceMultiplier: 1,

	// Bluetooth services.
	broadcastFTMS: true,
	broadcastRSC: false,

	// ANT+ broadcast: 'off', 'sdm' (footpod), 'bikeCadence' or 'bikeSpeedCadence'.
	antProfile: 'off',
	antDeviceId: 4321,
	// Length of one step (one footfall), used to estimate cadence from speed
	// when the machine doesn't report it (metres).
	stepLength: 0.75,
	// Used by the bike speed & cadence profile (metres).
	wheelCircumference: 2.096,

	// FTMS control point: what apps (Kinomap, Zwift...) are allowed to change.
	controlIncline: true,
	controlSpeed: true,
	controlResistance: true,
	// Scale applied to incoming requests, e.g. 0.5 to ride a route's hills at half height.
	inclineScale: 1,
	resistanceScale: 1,
	// Cross trainers: Kinomap only sends resistance, so optionally move the
	// incline too, mapping the resistance range onto the incline range.
	inclineFromResistance: false,
	// Speed limits for apps (km/h).
	speedMin: 0,
	speedMax: 20,

	// Machine limits, used to clamp control requests from apps and advertised to them.
	inclineMin: 0,
	inclineMax: 15,
	inclineStep: 0.5,
	resistanceMin: 1,
	resistanceMax: 24,
	resistanceStep: 1,

	// Log the Bluetooth/iFit conversation (see the web UI's Debug log page).
	debug: false
});

/** Settings that only take effect after Zwifit restarts. */
const NEEDS_RESTART = ['machineType', 'deviceName', 'broadcastFTMS', 'broadcastRSC', 'ble'];

const MACHINE_TYPES = ['treadmill', 'crossTrainer'];
const ANT_PROFILES = ['off', 'sdm', 'bikeCadence', 'bikeSpeedCadence'];

let file = path.join(__dirname, '..', 'settings.conf');
const values = { ...DEFAULTS };

/*
 Public API.
 */
module.exports = {
	DEFAULTS,
	NEEDS_RESTART,
	MACHINE_TYPES,
	ANT_PROFILES,
	values,
	load,
	save,
	update,
	toJSON,
	migrate,
	sanitize,
	deviceName,
	isCrossTrainer: () => values.machineType === 'crossTrainer',
	setFile: f => { file = f; }
};

/*
 Implementation.
 */

/** Loads settings.conf. Returns false if there is none yet (first run). */
function load() {
	if (!fs.existsSync(file)) {
		return false;
	}
	let raw;
	try {
		raw = yaml.load(fs.readFileSync(file, 'utf8')) || {};
	}
	catch (err) {
		console.error(`Settings: could not read ${file}: ${err.message}`);
		return false;
	}
	Object.assign(values, DEFAULTS, sanitize(migrate(raw)));
	if (raw.version !== VERSION) {
		console.log(`Settings: upgraded settings.conf from version ${raw.version || 1} to ${VERSION}.`);
		save();
	}
	return true;
}

function save() {
	fs.writeFileSync(file, yaml.dump(toJSON()), 'utf8');
}

/**
 * Applies changes (e.g. from the web UI), saves them, and announces them.
 * Returns the keys that changed.
 */
function update(changes) {
	const clean = sanitize(changes);
	const changed = Object.keys(clean).filter(key => key !== 'version' && values[key] !== clean[key]);
	if (!changed.length) {
		return changed;
	}
	for (const key of changed) {
		values[key] = clean[key];
	}
	save();
	bus.emit('settingsChanged', changed);
	return changed;
}

function toJSON() {
	return { ...values };
}

/** The Bluetooth name to advertise. */
function deviceName() {
	if (values.deviceName) {
		return values.deviceName;
	}
	return values.machineType === 'crossTrainer' ? 'Zwifit Cross Trainer' : 'Zwifit Treadmill';
}

/**
 * Converts a version 1 settings.conf (the original zwifit, or the modified
 * treadmill/stepper Pis) into the current format.
 */
function migrate(raw) {
	if (!raw || (raw.version || 1) >= VERSION) {
		return raw || {};
	}
	const out = { ...raw };
	// The modified stepper Pi was the only one with resistance limits.
	const wasCrossTrainer = raw.maxres !== undefined;
	if (out.machineType === undefined) {
		out.machineType = wasCrossTrainer ? 'crossTrainer' : 'treadmill';
	}
	if (raw.broadcastANT !== undefined) {
		out.antProfile = raw.broadcastANT
			? (wasCrossTrainer ? 'bikeSpeedCadence' : 'sdm')
			: 'off';
	}
	const renames = {
		maxinc: 'inclineMax',
		mininc: 'inclineMin',
		minstep: 'inclineStep',
		maxres: 'resistanceMax',
		minres: 'resistanceMin',
		minstepres: 'resistanceStep'
	};
	for (const [from, to] of Object.entries(renames)) {
		if (raw[from] !== undefined) {
			out[to] = raw[from];
		}
		delete out[from];
	}
	delete out.broadcastANT;
	out.version = VERSION;
	return out;
}

/** Drops unknown keys and coerces values to the type of their default. */
function sanitize(input) {
	const out = {};
	if (!input || typeof input !== 'object') {
		return out;
	}
	for (const [key, value] of Object.entries(input)) {
		if (!(key in DEFAULTS)) {
			continue;
		}
		const def = DEFAULTS[key];
		if (typeof def === 'number') {
			const n = typeof value === 'number' ? value : parseFloat(value);
			if (Number.isFinite(n)) {
				out[key] = n;
			}
		}
		else if (typeof def === 'boolean') {
			out[key] = value === true || value === 'true' || value === 1 || value === '1';
		}
		else if (typeof def === 'string') {
			out[key] = value === null || value === undefined ? '' : String(value).trim();
		}
		else {
			// null defaults: the Bluetooth iFit pairing data, kept as-is.
			out[key] = value;
		}
	}
	if (out.machineType !== undefined && !MACHINE_TYPES.includes(out.machineType)) {
		delete out.machineType;
	}
	if (out.antProfile !== undefined && !ANT_PROFILES.includes(out.antProfile)) {
		delete out.antProfile;
	}
	if (out.speedMultiplier !== undefined && out.speedMultiplier <= 0) {
		delete out.speedMultiplier;
	}
	if (out.antDeviceId !== undefined) {
		out.antDeviceId = Math.min(Math.max(Math.round(out.antDeviceId), 1), 65535);
	}
	for (const key of ['inclineStep', 'resistanceStep', 'stepLength', 'wheelCircumference', 'cadenceMultiplier', 'inclineScale', 'resistanceScale', 'speedMax']) {
		if (out[key] !== undefined && out[key] <= 0) {
			delete out[key];
		}
	}
	if (out.speedMin !== undefined && out.speedMin < 0) {
		out.speedMin = 0;
	}
	return out;
}
