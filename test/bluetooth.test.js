'use strict';

/**
 * Drives the Bluetooth server through a fake bleno the way Kinomap does:
 * connect, read the features, subscribe, request control, set the incline.
 */
const { test, before } = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const { EventEmitter } = require('node:events');

// A minimal stand-in for @abandonware/bleno.
const fake = new EventEmitter();
fake.services = [];
fake.startAdvertising = () => setImmediate(() => fake.emit('advertisingStart', null));
fake.startAdvertisingWithEIRData = fake.startAdvertising;
fake.stopAdvertising = () => {};
fake.disconnect = () => {};
fake.setServices = (services, cb) => { fake.services = services; cb && cb(null); };
fake.Characteristic = class {
	constructor(options) {
		Object.assign(this, { RESULT_SUCCESS: 0, RESULT_INVALID_OFFSET: 7, RESULT_ATTR_NOT_LONG: 0x0b }, options);
	}
	onSubscribe(maxValueSize, cb) { this.updateValueCallback = cb; }
	onUnsubscribe() { this.updateValueCallback = null; }
};
fake.PrimaryService = class {
	constructor(options) { Object.assign(this, options); }
};

const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
	return request === '@abandonware/bleno' ? 'fake-bleno' : resolve.call(this, request, ...rest);
};
require.cache['fake-bleno'] = { id: 'fake-bleno', filename: 'fake-bleno', loaded: true, exports: fake };

const bus = require('../src/lib/bus');
const settings = require('../src/settings');
const debug = require('../src/lib/debugLog');
const bluetooth = require('../src/bluetooth');

const find = uuid => fake.services.flatMap(s => s.characteristics).find(c => c.uuid === uuid);

before(async () => {
	Object.assign(settings.values, settings.DEFAULTS, { machineType: 'treadmill', inclineMin: -3, inclineMax: 15, inclineStep: 0.5 });
	debug.force(true);
	bluetooth.start();
	fake.emit('stateChange', 'poweredOn');
	await new Promise(r => setImmediate(r));
});

test('advertises FTMS with the treadmill characteristics', () => {
	assert.strictEqual(fake.services.length, 1);
	assert.strictEqual(fake.services[0].uuid, '1826');
	assert.deepStrictEqual(fake.services[0].characteristics.map(c => c.uuid), ['2ACC', '2ACD', '2AD5', '2AD9', '2ADA']);
	assert.ok(find('2AD9').properties.includes('indicate'), 'control point must support indications');
});

test('feature and range reads', () => {
	let value;
	find('2AD5').onReadRequest(0, (result, data) => { value = data; });
	assert.strictEqual(value.toString('hex'), 'e2ff96000500');
});

test('Kinomap-style incline change: request control, then set incline, with replies', () => {
	const indications = [];
	const statuses = [];
	const requests = [];
	const onControl = r => requests.push(r);
	bus.on('controlRequested', onControl);

	fake.emit('accept', 'aa:bb:cc:dd:ee:ff');
	find('2AD9').onSubscribe(20, buf => indications.push(buf.toString('hex')));
	find('2ADA').onSubscribe(20, buf => statuses.push(buf.toString('hex')));

	const write = bytes => {
		let result;
		find('2AD9').onWriteRequest(Buffer.from(bytes), 0, false, r => { result = r; });
		return result;
	};
	assert.strictEqual(write([0x00]), 0);              // Request Control
	assert.strictEqual(write([0x03, 0x32, 0x00]), 0);  // 5.0 %
	assert.strictEqual(write([0x03, 0xEC, 0xFF]), 0);  // -2.0 %, a decline

	assert.deepStrictEqual(indications, ['800001', '800301', '800301']);
	assert.deepStrictEqual(statuses, ['063200', '06ecff']);
	assert.deepStrictEqual(requests, [{ incline: 5 }, { incline: -2 }]);
	bus.off('controlRequested', onControl);

	const messages = debug.entries().map(e => e.message);
	assert.ok(messages.includes('App connected: aa:bb:cc:dd:ee:ff'));
	assert.ok(messages.includes('App subscribed to Control Point responses'));
	assert.ok(messages.some(m => m === 'Control Point ← setTargetInclination (incline=-2)'), messages.join('\n'));
});

test('data notifications stream while subscribed', () => {
	const sent = [];
	find('2ACD').onSubscribe(20, buf => sent.push(buf));
	bus.emit('tick', { kph: 10, incline: 2, cadence: 0, resistance: 0, hr: 0 });
	assert.strictEqual(sent.length, 1);
	assert.strictEqual(sent[0].readUInt16LE(2), 1000);
});
