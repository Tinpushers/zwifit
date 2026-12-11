'use strict';

/**
 * Drives src/ant through a fake USB stick: open it, fire 'startup' (as the real
 * stick does after the network key is set), and check what gets written.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const { EventEmitter } = require('node:events');

const real = require('ant-plus/build/ant');
const written = [];
let lastStick = null;

class FakeStick extends EventEmitter {
	constructor() {
		super();
		this.maxChannels = 8;
		lastStick = this;
	}
	openAsync(cb) {
		setImmediate(() => cb());
		return { cancel() {} };
	}
	write(buf) { written.push(Buffer.from(buf)); }
	close() {}
}
const fake = { Messages: real.Messages, Constants: real.Constants, GarminStick2: FakeStick };

const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
	return request === 'ant-plus/build/ant' ? 'fake-ant' : resolve.call(this, request, ...rest);
};
require.cache['fake-ant'] = { id: 'fake-ant', filename: 'fake-ant', loaded: true, exports: fake };

const settings = require('../src/settings');
const ant = require('../src/ant');

const MSG = { assign: 0x42, channelId: 0x51, period: 0x43, frequency: 0x45, open: 0x4B, broadcast: 0x4E };
const xor = buf => buf.subarray(0, -1).reduce((a, b) => a ^ b, 0);

before(async () => {
	Object.assign(settings.values, settings.DEFAULTS, { antProfile: 'sdm', antDeviceId: 4321 });
	ant.start();
	await new Promise(r => setImmediate(r));
	lastStick.emit('startup');
});

after(() => ant.stop());

test('opens a transmit channel with the profile settings', () => {
	const ids = written.map(b => b[2]);
	assert.deepStrictEqual(ids.slice(0, 5), [MSG.assign, MSG.channelId, MSG.frequency, MSG.period, MSG.open]);
	const channelId = written[1];
	assert.strictEqual(channelId.readUInt16LE(4), 4321);
	assert.strictEqual(channelId[6], 124, 'SDM device type');
	const period = written[3];
	assert.strictEqual(period.readUInt16LE(4), 8134);
	assert.strictEqual(ant.state.broadcasting, true);
});

test('broadcasts data pages', async () => {
	await new Promise(r => setTimeout(r, 600));
	const broadcasts = written.filter(b => b[2] === MSG.broadcast);
	assert.ok(broadcasts.length >= 1, 'at least one broadcast');
	assert.strictEqual(broadcasts[0].length, 4 + 9);
});

test('every message has a correct checksum', () => {
	for (const buf of written) {
		assert.strictEqual(buf[buf.length - 1], xor(buf), buf.toString('hex'));
	}
});

test('fixes the ant-plus checksum when the true value is 0xFF', () => {
	// Header a4 09 4e 00 XORs to 0xe3, so a first byte of 0x1c makes 0xff.
	const msg = real.Messages.broadcastData(0, [0x1C, 0, 0, 0, 0, 0, 0, 0]);
	const expected = xor(msg);
	assert.strictEqual(expected, 0xFF);
	assert.strictEqual(msg[msg.length - 1], 0, 'ant-plus gets this one wrong');
	assert.strictEqual(ant._private.fixChecksum(msg)[msg.length - 1], 0xFF);
});
