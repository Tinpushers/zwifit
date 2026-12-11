'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const ftms = require('../src/bluetooth/ftms/encode');

const hex = buf => buf.toString('hex');

test('feature: treadmill advertises distance, incline, HR, time; speed and incline targets', () => {
	const buf = ftms.feature('treadmill');
	assert.strictEqual(buf.length, 8);
	assert.strictEqual(buf.readUInt32LE(0), (1 << 2) | (1 << 3) | (1 << 10) | (1 << 12));
	assert.strictEqual(buf.readUInt32LE(4), (1 << 0) | (1 << 1));
});

test('feature: cross trainer adds cadence, steps and resistance; incline and resistance targets', () => {
	const buf = ftms.feature('crossTrainer');
	const machine = buf.readUInt32LE(0);
	for (const bit of [1, 2, 3, 6, 7, 10, 12]) {
		assert.ok(machine & (1 << bit), `machine bit ${bit}`);
	}
	assert.strictEqual(buf.readUInt32LE(4), (1 << 1) | (1 << 2));
	// No reserved bits set (the old code set them all).
	assert.strictEqual(machine >>> 17, 0);
	assert.strictEqual(buf.readUInt32LE(4) >>> 17, 0);
});

test('treadmill data: 10 km/h, 2.5% incline, no heart rate', () => {
	const buf = ftms.treadmillData({ kph: 10, incline: 2.5, hr: 0, meters: 1234, seconds: 600 });
	const flags = buf.readUInt16LE(0);
	assert.strictEqual(flags, (1 << 2) | (1 << 3) | (1 << 10));
	assert.strictEqual(buf.readUInt16LE(2), 1000);         // 0.01 km/h
	assert.strictEqual(buf.readUIntLE(4, 3), 1234);        // metres
	assert.strictEqual(buf.readInt16LE(7), 25);            // 0.1 %
	assert.strictEqual(buf.readInt16LE(9), 14);            // atan(2.5%) = 1.43 degrees
	assert.strictEqual(buf.readUInt16LE(11), 600);         // seconds
	assert.strictEqual(buf.length, 13);
});

test('treadmill data: decline and heart rate', () => {
	const buf = ftms.treadmillData({ kph: 5, incline: -3, hr: 142 });
	assert.ok(buf.readUInt16LE(0) & (1 << 8), 'heart rate flag');
	assert.strictEqual(buf.readInt16LE(7), -30);
	assert.strictEqual(buf.readUInt8(11), 142);
	assert.strictEqual(buf.length, 14);
});

test('cross trainer data: 24-bit flags and field order', () => {
	const buf = ftms.crossTrainerData({ kph: 12.34, cadence: 61.6, incline: 4, resistance: 8, hr: 130, meters: 500, seconds: 90 });
	const flags = buf.readUIntLE(0, 3);
	assert.strictEqual(flags, (1 << 2) | (1 << 3) | (1 << 6) | (1 << 7) | (1 << 11) | (1 << 13));
	assert.strictEqual(buf.readUInt16LE(3), 1234);     // speed
	assert.strictEqual(buf.readUIntLE(5, 3), 500);     // distance
	assert.strictEqual(buf.readUInt16LE(8), 62);       // steps/min
	assert.strictEqual(buf.readUInt16LE(10), 62);      // average step rate
	assert.strictEqual(buf.readInt16LE(12), 40);       // incline
	assert.strictEqual(buf.readInt16LE(16), 8);        // resistance
	assert.strictEqual(buf.readUInt8(18), 130);        // heart rate
	assert.strictEqual(buf.readUInt16LE(19), 90);      // elapsed
	assert.strictEqual(buf.length, 21);
});

test('range: -3% to 15% in 1% steps (the old code wrote overlapping fields)', () => {
	assert.strictEqual(hex(ftms.range(-3, 15, 1)), 'e2ff96000a00');
});

test('control point: incline is signed, so declines work', () => {
	const cp = ftms.parseControlPoint(Buffer.from([0x03, 0xE2, 0xFF])); // -30 = -3.0%
	assert.deepStrictEqual(cp, { op: 3, incline: -3 });
	assert.deepStrictEqual(ftms.parseControlPoint(Buffer.from([0x03, 0x2C, 0x01])), { op: 3, incline: 30 });
});

test('control point: resistance as uint8 or sint16, 0.1 resolution', () => {
	assert.deepStrictEqual(ftms.parseControlPoint(Buffer.from([0x04, 50])), { op: 4, resistance: 5 });
	assert.deepStrictEqual(ftms.parseControlPoint(Buffer.from([0x04, 0x78, 0x00])), { op: 4, resistance: 12 });
});

test('control point: speed, request control, unsupported and malformed', () => {
	assert.deepStrictEqual(ftms.parseControlPoint(Buffer.from([0x02, 0xE8, 0x03])), { op: 2, kph: 10 });
	assert.deepStrictEqual(ftms.parseControlPoint(Buffer.from([0x00])), { op: 0 });
	assert.deepStrictEqual(ftms.parseControlPoint(Buffer.from([0x05, 0x64, 0x00])), { op: 5, error: ftms.RESULT.notSupported });
	assert.deepStrictEqual(ftms.parseControlPoint(Buffer.from([0x03])), { op: 3, error: ftms.RESULT.invalidParameter });
});

test('control point response and status', () => {
	assert.strictEqual(hex(ftms.controlPointResponse(0x03, ftms.RESULT.success)), '800301');
	assert.strictEqual(hex(ftms.status(ftms.STATUS.targetInclineChanged, -2)), '06ecff');
	assert.strictEqual(hex(ftms.status(ftms.STATUS.targetResistanceChanged, 7)), '0746');
});
