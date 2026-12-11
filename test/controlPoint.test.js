'use strict';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
const bus = require('../src/lib/bus');
const settings = require('../src/settings');
const { handleControlPoint } = require('../src/bluetooth');

let requests;
bus.on('controlRequested', r => requests.push(r));

beforeEach(() => {
	requests = [];
	Object.assign(settings.values, settings.DEFAULTS, {
		inclineMin: -3, inclineMax: 15, inclineStep: 1,
		resistanceMin: 1, resistanceMax: 24, resistanceStep: 1
	});
});

const write = (...bytes) => handleControlPoint(Buffer.from(bytes));

test('incline is clamped and snapped to the step', () => {
	settings.values.machineType = 'treadmill';
	write(0x03, 0x1E, 0x00);           // 3.0%
	write(0x03, 0xE2, 0xFF);           // -3.0%
	write(0x03, 0x9C, 0xFF);           // -10.0%, below the minimum
	write(0x03, 0xF4, 0x01);           // 50.0%, above the maximum
	write(0x03, 0x1A, 0x00);           // 2.6%, snapped to 3
	assert.deepStrictEqual(requests.map(r => r.incline), [3, -3, -3, 15, 3]);
});

test('successful writes answer with a success indication and a status notification', () => {
	const { response, status } = write(0x03, 0x32, 0x00);
	assert.strictEqual(response.toString('hex'), '800301');
	assert.strictEqual(status.toString('hex'), '063200');
});

test('resistance only on cross trainers', () => {
	settings.values.machineType = 'treadmill';
	assert.strictEqual(write(0x04, 100).response.toString('hex'), '800402');
	assert.deepStrictEqual(requests, []);

	settings.values.machineType = 'crossTrainer';
	assert.strictEqual(write(0x04, 100).response.toString('hex'), '800401');
	write(0x04, 0xFA);                 // 25.0, above the maximum of 24
	assert.deepStrictEqual(requests, [{ resistance: 10 }, { resistance: 24 }]);
});

test('speed only on treadmills', () => {
	settings.values.machineType = 'crossTrainer';
	assert.strictEqual(write(0x02, 0xE8, 0x03).response.toString('hex'), '800202');
	settings.values.machineType = 'treadmill';
	assert.strictEqual(write(0x02, 0xE8, 0x03).response.toString('hex'), '800201');
	assert.deepStrictEqual(requests, [{ kph: 10 }]);
});

test('request control, start and stop are acknowledged without changing anything', () => {
	for (const op of [0x00, 0x07, 0x08]) {
		assert.strictEqual(write(op, 0x01).response[2], 0x01);
	}
	assert.deepStrictEqual(requests, []);
});

test('incline scale: a 10% hill at 50% becomes 5%', () => {
	settings.values.inclineScale = 0.5;
	write(0x03, 0x64, 0x00);           // 10.0%
	assert.deepStrictEqual(requests, [{ incline: 5 }]);
});

test('switching control off refuses the request and stops advertising it', () => {
	const ftms = require('../src/bluetooth/ftms/encode');
	settings.values.machineType = 'treadmill';
	settings.values.controlIncline = false;
	assert.strictEqual(write(0x03, 0x32, 0x00).response.toString('hex'), '800302');
	assert.deepStrictEqual(requests, []);
	const target = ftms.feature('treadmill', { speed: true, incline: false }).readUInt32LE(4);
	assert.strictEqual(target, 1 << 0);
});

test('speed is kept within the speed limits', () => {
	settings.values.machineType = 'treadmill';
	settings.values.speedMax = 16;
	write(0x02, 0xD0, 0x07);           // 20.00 km/h
	assert.deepStrictEqual(requests, [{ kph: 16 }]);
});

test('cross trainers can move the incline with the resistance', () => {
	Object.assign(settings.values, {
		machineType: 'crossTrainer', inclineFromResistance: true,
		resistanceMin: 0, resistanceMax: 24, inclineMin: 0, inclineMax: 12, inclineStep: 1
	});
	write(0x04, 120);                  // resistance 12.0 -> halfway -> incline 6
	write(0x04, 120);                  // same again: the ramp isn't moved again
	write(0x04, 240);                  // resistance 24.0 -> top -> incline 12
	write(0x04, 0);                    // resistance 0 -> bottom -> incline 0
	assert.deepStrictEqual(requests, [
		{ resistance: 12, incline: 6 },
		{ resistance: 12 },
		{ resistance: 24, incline: 12 },
		{ resistance: 0, incline: 0 }
	]);
});

test('incline follows resistance only when switched on', () => {
	Object.assign(settings.values, { machineType: 'crossTrainer', resistanceMin: 0, resistanceMax: 24 });
	write(0x04, 120);
	assert.deepStrictEqual(requests, [{ resistance: 12 }]);
});
