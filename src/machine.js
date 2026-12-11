'use strict';

/**
 * The live state of the machine, as reported by iFit.
 *
 * Bluetooth and ANT+ read smoothed ("ramped") values from here so that apps see
 * gentle changes rather than steps, and time and distance are accumulated here
 * so every output agrees.
 */
const bus = require('./lib/bus');

const KM_PER_MILE = 1.609344;
const RAMPED = ['kph', 'incline', 'cadence', 'resistance', 'hr'];
const IDLE_RESET_SECONDS = 60 * 60;

const current = {
	kph: 0,
	mph: 0,
	incline: 0,
	cadence: 0,
	resistance: 0,
	hr: 0,
	// Accumulated for the current workout.
	time: 0,
	kilometers: 0,
	miles: 0
};
const ramped = Object.fromEntries(RAMPED.map(key => [key, 0]));

let lastTickAt = null;
let idle = true;
let idleSeconds = 0;

module.exports = {
	current,
	ramped,
	apply,
	tick,
	reset,
	KM_PER_MILE
};

bus.on('changeReceived', apply);

/** Applies values reported by the machine. Accepts kph or mph. */
function apply(data) {
	if (!data) {
		return;
	}
	if (isNum(data.kph)) {
		current.kph = Math.max(0, data.kph);
		current.mph = current.kph / KM_PER_MILE;
	}
	else if (isNum(data.mph)) {
		current.mph = Math.max(0, data.mph);
		current.kph = current.mph * KM_PER_MILE;
	}
	for (const key of ['incline', 'cadence', 'resistance', 'hr']) {
		if (isNum(data[key])) {
			current[key] = data[key];
		}
	}
}

/**
 * Advances time and distance, and moves the ramped values towards the current
 * ones. Call this regularly; `now` is in milliseconds.
 */
function tick(now = Date.now()) {
	const seconds = lastTickAt === null ? 0 : Math.max(0, (now - lastTickAt) / 1000);
	lastTickAt = now;

	if (current.kph > 0) {
		if (idle) {
			idle = false;
			current.time = 0;
			current.kilometers = 0;
			current.miles = 0;
		}
		idleSeconds = 0;
		current.time += seconds;
		current.kilometers += current.kph / 3600 * seconds;
		current.miles = current.kilometers / KM_PER_MILE;
	}
	else if (!idle) {
		idleSeconds += seconds;
		if (idleSeconds >= IDLE_RESET_SECONDS) {
			idle = true;
		}
	}

	for (const key of RAMPED) {
		const delta = current[key] - ramped[key];
		// Close enough? Snap to it. Otherwise move a fifth of the way.
		if (Math.abs(delta) <= 0.04) {
			ramped[key] = current[key];
		}
		else {
			ramped[key] += delta * 0.2;
		}
	}
	return ramped;
}

function reset() {
	for (const key of Object.keys(current)) {
		current[key] = 0;
	}
	for (const key of RAMPED) {
		ramped[key] = 0;
	}
	lastTickAt = null;
	idle = true;
	idleSeconds = 0;
}

function isNum(v) {
	return typeof v === 'number' && Number.isFinite(v);
}
