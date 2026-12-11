'use strict';

/**
 * Running Speed and Cadence service (0x1814). Some apps (e.g. RunSocial) only
 * understand this rather than FTMS.
 */

const UUID = {
	service: '1814',
	measurement: '2A53',
	feature: '2A54'
};

module.exports = { UUID, measurement, feature, cadenceFromSpeed };

/** RSC Feature: no optional features. */
function feature() {
	return Buffer.from([0x00, 0x00]);
}

/** RSC Measurement: flags, speed (1/256 m/s), cadence (steps per minute). */
function measurement({ kph = 0, cadence = 0 }) {
	const metersPerSecond = Math.max(0, kph) * 1000 / 3600;
	// Bit 2 of the flags: 1 = running, 0 = walking. Call it running from 8 km/h.
	const flags = kph >= 8 ? 0x04 : 0x00;
	const buf = Buffer.alloc(4);
	buf.writeUInt8(flags, 0);
	buf.writeUInt16LE(Math.min(Math.round(metersPerSecond * 256), 0xFFFF), 1);
	buf.writeUInt8(Math.min(Math.max(Math.round(cadence), 0), 255), 3);
	return buf;
}

/** Estimated steps per minute from speed, for machines that don't report cadence. */
function cadenceFromSpeed(kph, stepLength) {
	if (!(kph > 0) || !(stepLength > 0)) {
		return 0;
	}
	return (kph * 1000 / 60) / stepLength;
}
