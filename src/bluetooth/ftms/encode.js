'use strict';

/**
 * Pure encoders/decoders for the Bluetooth Fitness Machine Service (FTMS, 0x1826).
 * Kept free of bleno so they can be unit tested anywhere.
 *
 * Spec: Bluetooth SIG "Fitness Machine Service" v1.0.
 */

const UUID = {
	service: '1826',
	feature: '2ACC',
	treadmillData: '2ACD',
	crossTrainerData: '2ACE',
	supportedInclinationRange: '2AD5',
	supportedResistanceRange: '2AD6',
	controlPoint: '2AD9',
	status: '2ADA'
};

const OP = {
	requestControl: 0x00,
	reset: 0x01,
	setTargetSpeed: 0x02,
	setTargetInclination: 0x03,
	setTargetResistance: 0x04,
	setTargetPower: 0x05,
	startOrResume: 0x07,
	stopOrPause: 0x08,
	responseCode: 0x80
};

const RESULT = {
	success: 0x01,
	notSupported: 0x02,
	invalidParameter: 0x03,
	failed: 0x04,
	controlNotPermitted: 0x05
};

const STATUS = {
	reset: 0x01,
	stoppedOrPaused: 0x02,
	startedOrResumed: 0x04,
	targetSpeedChanged: 0x05,
	targetInclineChanged: 0x06,
	targetResistanceChanged: 0x07
};

module.exports = {
	UUID,
	OP,
	RESULT,
	STATUS,
	bits,
	feature,
	treadmillData,
	crossTrainerData,
	range,
	parseControlPoint,
	controlPointResponse,
	status
};

/** Turns a list of set bit positions into a number. */
function bits(...positions) {
	return positions.reduce((n, p) => (n | (1 << p)) >>> 0, 0);
}

/**
 * Fitness Machine Feature (0x2ACC): 32-bit machine features then 32-bit
 * target-setting features. Reserved bits must be zero.
 */
function feature(machineType, allow = { speed: true, incline: true, resistance: true }) {
	// Machine feature bits.
	const CADENCE = 1, TOTAL_DISTANCE = 2, INCLINATION = 3, STEP_COUNT = 6, RESISTANCE = 7,
		HEART_RATE = 10, ELAPSED_TIME = 12;
	// Target setting bits.
	const T_SPEED = 0, T_INCLINATION = 1, T_RESISTANCE = 2;

	// Only advertise the targets apps are allowed to set.
	let machine, targets;
	if (machineType === 'crossTrainer') {
		machine = bits(CADENCE, TOTAL_DISTANCE, INCLINATION, STEP_COUNT, RESISTANCE, HEART_RATE, ELAPSED_TIME);
		targets = [allow.incline && T_INCLINATION, allow.resistance && T_RESISTANCE];
	}
	else {
		machine = bits(TOTAL_DISTANCE, INCLINATION, HEART_RATE, ELAPSED_TIME);
		targets = [allow.speed && T_SPEED, allow.incline && T_INCLINATION];
	}
	const target = bits(...targets.filter(t => typeof t === 'number'));
	const buf = Buffer.alloc(8);
	buf.writeUInt32LE(machine, 0);
	buf.writeUInt32LE(target, 4);
	return buf;
}

/**
 * Treadmill Data (0x2ACD).
 * Fields: speed, total distance, inclination + ramp angle, heart rate (if known), elapsed time.
 */
function treadmillData({ kph = 0, incline = 0, hr = 0, meters = 0, seconds = 0 }) {
	// Flag bits. Bit 0 clear means "instantaneous speed is present".
	const TOTAL_DISTANCE = 2, INCLINATION = 3, HEART_RATE = 8, ELAPSED_TIME = 10;
	const hasHr = hr > 0;
	const flags = bits(TOTAL_DISTANCE, INCLINATION, ELAPSED_TIME, ...(hasHr ? [HEART_RATE] : []));

	const w = writer();
	w.u16(flags);
	w.u16(speed(kph));
	w.u24(clamp(Math.round(meters), 0, 0xFFFFFF));
	w.s16(inclinePercent(incline));
	w.s16(rampAngle(incline));
	if (hasHr) {
		w.u8(clamp(Math.round(hr), 0, 255));
	}
	w.u16(clamp(Math.round(seconds), 0, 0xFFFF));
	return w.done();
}

/**
 * Cross Trainer Data (0x2ACE). Note the 24-bit flags field.
 * Fields: speed, total distance, step rate, inclination + ramp angle, resistance,
 * heart rate (if known), elapsed time.
 */
function crossTrainerData({ kph = 0, cadence = 0, incline = 0, resistance = 0, hr = 0, meters = 0, seconds = 0 }) {
	const TOTAL_DISTANCE = 2, STEP_COUNT = 3, INCLINATION = 6, RESISTANCE = 7, HEART_RATE = 11, ELAPSED_TIME = 13;
	const hasHr = hr > 0;
	const flags = bits(TOTAL_DISTANCE, STEP_COUNT, INCLINATION, RESISTANCE, ELAPSED_TIME, ...(hasHr ? [HEART_RATE] : []));
	const stepRate = clamp(Math.round(cadence), 0, 0xFFFF);

	const w = writer();
	w.u24(flags);
	w.u16(speed(kph));
	w.u24(clamp(Math.round(meters), 0, 0xFFFFFF));
	// Step count: steps per minute, then average step rate.
	w.u16(stepRate);
	w.u16(stepRate);
	w.s16(inclinePercent(incline));
	w.s16(rampAngle(incline));
	// Resistance is sent as the machine's own level (resolution 1). This is
	// what the original stepper Pi sent and what Kinomap displays correctly.
	w.s16(clamp(Math.round(resistance), -32768, 32767));
	if (hasHr) {
		w.u8(clamp(Math.round(hr), 0, 255));
	}
	w.u16(clamp(Math.round(seconds), 0, 0xFFFF));
	return w.done();
}

/**
 * Supported Inclination Range (0x2AD5) and Supported Resistance Level Range
 * (0x2AD6) share a layout: sint16 min, sint16 max, uint16 increment, all
 * with a resolution of 0.1.
 */
function range(min, max, step) {
	const buf = Buffer.alloc(6);
	buf.writeInt16LE(clamp(Math.round(min * 10), -32768, 32767), 0);
	buf.writeInt16LE(clamp(Math.round(max * 10), -32768, 32767), 2);
	buf.writeUInt16LE(clamp(Math.round(step * 10), 0, 0xFFFF), 4);
	return buf;
}

/**
 * Decodes a Fitness Machine Control Point write.
 * Returns { op, ...params } or { op, error } when the parameters are malformed.
 */
function parseControlPoint(data) {
	if (!Buffer.isBuffer(data) || data.length < 1) {
		return { op: null, error: RESULT.invalidParameter };
	}
	const op = data.readUInt8(0);
	const need = n => data.length >= n;
	switch (op) {
		case OP.requestControl:
		case OP.reset:
		case OP.startOrResume:
			return { op };
		case OP.stopOrPause:
			// 1 = stop, 2 = pause.
			return { op, pause: need(2) && data.readUInt8(1) === 2 };
		case OP.setTargetSpeed:
			if (!need(3)) return { op, error: RESULT.invalidParameter };
			return { op, kph: data.readUInt16LE(1) / 100 };
		case OP.setTargetInclination:
			// Signed, 0.1 % resolution: negative values are declines.
			if (!need(3)) return { op, error: RESULT.invalidParameter };
			return { op, incline: data.readInt16LE(1) / 10 };
		case OP.setTargetResistance:
			// FTMS 1.0 says uint8 with 0.1 resolution; some apps send sint16. Accept both.
			if (need(3)) return { op, resistance: data.readInt16LE(1) / 10 };
			if (need(2)) return { op, resistance: data.readUInt8(1) / 10 };
			return { op, error: RESULT.invalidParameter };
		default:
			return { op, error: RESULT.notSupported };
	}
}

/** The indication sent back after every control point write. */
function controlPointResponse(op, result) {
	return Buffer.from([OP.responseCode, op & 0xFF, result]);
}

/** Fitness Machine Status (0x2ADA) notifications. */
function status(code, value) {
	switch (code) {
		case STATUS.targetSpeedChanged: {
			const b = Buffer.alloc(3);
			b.writeUInt8(code, 0);
			b.writeUInt16LE(speed(value), 1);
			return b;
		}
		case STATUS.targetInclineChanged: {
			const b = Buffer.alloc(3);
			b.writeUInt8(code, 0);
			b.writeInt16LE(inclinePercent(value), 1);
			return b;
		}
		case STATUS.targetResistanceChanged:
			return Buffer.from([code, clamp(Math.round(value * 10), 0, 255)]);
		case STATUS.stoppedOrPaused:
			return Buffer.from([code, value ? 2 : 1]);
		default:
			return Buffer.from([code]);
	}
}

/*
 Helpers.
 */

function speed(kph) {
	// uint16, 0.01 km/h.
	return clamp(Math.round(kph * 100), 0, 0xFFFF);
}

function inclinePercent(incline) {
	// sint16, 0.1 %.
	return clamp(Math.round(incline * 10), -32768, 32767);
}

function rampAngle(incline) {
	// sint16, 0.1 degree.
	const degrees = Math.atan(incline / 100) * 180 / Math.PI;
	return clamp(Math.round(degrees * 10), -32768, 32767);
}

function clamp(v, min, max) {
	return Math.min(Math.max(Number.isFinite(v) ? v : 0, min), max);
}

function writer() {
	const bytes = [];
	return {
		u8: v => bytes.push(v & 0xFF),
		u16(v) { bytes.push(v & 0xFF, (v >> 8) & 0xFF); },
		s16(v) { this.u16(v & 0xFFFF); },
		u24(v) { bytes.push(v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF); },
		done: () => Buffer.from(bytes)
	};
}
