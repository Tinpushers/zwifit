'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const settings = require('../src/settings');

// The settings.conf files from the two original Raspberry Pis (IP removed).
const STEPPER_V1 = `version: 1
metric: true
ip: 192.0.2.10
lastIP: null
speedOffset: 0
speedMultiplier: 0.5
broadcastRSC: false
broadcastFTMS: true
broadcastANT: true
ble: false
bleCode: null
bleActivation: null
bleDetails: null
bleServices: null
bleAdvertisingData: null
bleScanData: null
maxinc: 15
mininc: -3
minstep: 1
maxres: 24
minres: 0
minstepres: 1
`;
const TREADMILL_V1 = `version: 1
metric: true
ip: 192.0.2.11
lastIP: null
speedOffset: 0
speedMultiplier: 1
broadcastRSC: false
broadcastFTMS: true
broadcastANT: true
ble: false
maxinc: 15
mininc: -3
minstep: 1
`;

function loadFrom(text) {
	const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zwifit-')), 'settings.conf');
	fs.writeFileSync(file, text);
	settings.setFile(file);
	assert.ok(settings.load());
	return { file, values: { ...settings.values } };
}

test('the stepper Pi migrates to a cross trainer with bike speed & cadence', () => {
	const { file, values } = loadFrom(STEPPER_V1);
	assert.strictEqual(values.version, 2);
	assert.strictEqual(values.machineType, 'crossTrainer');
	assert.strictEqual(values.antProfile, 'bikeSpeedCadence');
	assert.strictEqual(values.speedMultiplier, 0.5);
	assert.strictEqual(values.ip, '192.0.2.10');
	assert.strictEqual(values.lastIP, '');
	assert.deepStrictEqual(
		[values.inclineMin, values.inclineMax, values.inclineStep, values.resistanceMin, values.resistanceMax, values.resistanceStep],
		[-3, 15, 1, 0, 24, 1]
	);
	// Saved back in the new format, without the old keys.
	const saved = fs.readFileSync(file, 'utf8');
	assert.match(saved, /^version: 2$/m);
	assert.doesNotMatch(saved, /maxinc|broadcastANT/);
});

test('the treadmill Pi migrates to a treadmill with a footpod', () => {
	const { values } = loadFrom(TREADMILL_V1);
	assert.strictEqual(values.machineType, 'treadmill');
	assert.strictEqual(values.antProfile, 'sdm');
	assert.strictEqual(values.inclineMin, -3);
});

test('update coerces types from the web UI and ignores junk', () => {
	loadFrom('version: 2\n');
	const changed = settings.update({
		speedOffset: '0.5',
		metric: 'true',
		antProfile: 'sdm',
		antDeviceId: '70000',
		machineType: 'rowing machine',
		speedMultiplier: '-1',
		hacker: 'yes'
	});
	assert.deepStrictEqual(changed.sort(), ['antDeviceId', 'antProfile', 'metric', 'speedOffset']);
	assert.strictEqual(settings.values.speedOffset, 0.5);
	assert.strictEqual(settings.values.metric, true);
	assert.strictEqual(settings.values.antDeviceId, 65535);
	assert.strictEqual(settings.values.machineType, 'treadmill');
	assert.strictEqual(settings.values.speedMultiplier, 1);
	assert.strictEqual(settings.values.hacker, undefined);
});
