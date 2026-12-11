'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createEncoder, RevolutionCounter, PROFILES } = require('../src/ant/profiles');

const PERIOD = 0.25;

/** Runs an encoder for `seconds` and returns every payload. */
function run(profile, values, seconds, options) {
	const encoder = createEncoder(profile, options);
	const out = [];
	for (let t = 0; t <= seconds + 1e-9; t += PERIOD) {
		out.push(encoder.next(values, t));
	}
	return out;
}

test('profiles use the ANT+ device types and periods', () => {
	assert.deepStrictEqual(
		Object.fromEntries(Object.entries(PROFILES).map(([k, p]) => [k, [p.deviceType, p.period]])),
		{ sdm: [124, 8134], bikeCadence: [122, 8102], bikeSpeedCadence: [121, 8086] }
	);
});

test('revolution counter back-dates events and rolls over at 16 bits', () => {
	const c = new RevolutionCounter();
	c.advance(1, 0.25, 0.25);
	assert.strictEqual(c.count, 0);
	c.advance(1, 1.1, 0.85);            // revolutions = 1.1, completed at 1.0 s
	assert.strictEqual(c.count, 1);
	assert.ok(Math.abs(c.eventTime - 1.0) < 1e-9);
	assert.deepStrictEqual(c.toAnt(), { time: 1024, count: 1 });

	c.count = 65536 + 5;
	c.eventTime = 64 + 0.5;               // 64.5 s = 66048/1024, rolls over
	assert.deepStrictEqual(c.toAnt(), { time: 66048 & 0xFFFF, count: 5 });
});

test('stopping does not divide by zero (the old cadence code did)', () => {
	const pages = run('bikeCadence', { kph: 0, cadence: 0 }, 5);
	for (const p of pages) {
		assert.strictEqual(p.length, 8);
		assert.ok([...p].every(b => Number.isInteger(b) && b >= 0 && b <= 255));
	}
	assert.strictEqual(pages.at(-1).readUInt16LE(6), 0);
});

test('bike cadence: 60 RPM gives one revolution per second', () => {
	const pages = run('bikeCadence', { cadence: 60 }, 10);
	const last = pages.at(-1);
	assert.strictEqual(last[0], 0x00);
	assert.strictEqual(last.readUInt16LE(6), 10);          // revolutions
	assert.strictEqual(last.readUInt16LE(4), 10 * 1024);   // event time, 1/1024 s
});

test('bike speed & cadence: 7.5456 km/h on a 2.096 m wheel is one wheel revolution per second', () => {
	const pages = run('bikeSpeedCadence', { kph: 7.5456, cadence: 90 }, 4);
	const last = pages.at(-1);
	assert.strictEqual(last.readUInt16LE(2), 6);   // crank revolutions in 4 s at 90 RPM
	assert.strictEqual(last.readUInt16LE(6), 4);   // wheel revolutions
});

test('footpod alternates page 1 and page 2', () => {
	const pages = run('sdm', { kph: 10.8, cadence: 85.5 }, 2);
	assert.deepStrictEqual(pages.slice(0, 4).map(p => p[0]), [1, 2, 1, 2]);

	// 10.8 km/h = 3 m/s.
	const page1 = pages.at(-1)[0] === 1 ? pages.at(-1) : pages.at(-2);
	assert.strictEqual(page1[4] & 0x0F, 3);         // speed integer
	assert.strictEqual(page1[5], 0);                // speed fraction
	assert.strictEqual(page1[3], 6);                // 2 s at 3 m/s = 6 m

	const page2 = pages.find(p => p[0] === 2);
	assert.strictEqual(page2[3], 85);               // cadence integer
	assert.strictEqual(page2[4] >> 4, 8);           // 0.5 * 16
	assert.strictEqual(page2[4] & 0x0F, 3);
	assert.strictEqual(page2[7], 0x01);             // active
});
