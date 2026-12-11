'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { parseValues, controlMessage } = require('../src/ifit/parse');

const metric = { metric: true, speedOffset: 0, speedMultiplier: 1 };
const imperial = { metric: false, speedOffset: 0, speedMultiplier: 1 };

test('treadmill values', () => {
	assert.deepStrictEqual(
		parseValues({ KPH: '8.0', MPH: '4.97', Incline: '2.5', 'Chest Pulse': '120', Cadence: '160' }, metric),
		{ kph: 8, incline: 2.5, hr: 120, cadence: 160 }
	);
});

test('elliptical values use RPM and resistance', () => {
	assert.deepStrictEqual(
		parseValues({ KPH: '10.0', RPM: '55', Resistance: '6' }, metric),
		{ kph: 10, cadence: 55, resistance: 6 }
	);
});

test('speed offset and multiplier, and falling back to the other unit', () => {
	assert.deepStrictEqual(parseValues({ KPH: '10' }, { ...imperial, speedOffset: 1, speedMultiplier: 0.5 }), { kph: 5.5 });
	assert.deepStrictEqual(parseValues({ KPH: '0.05' }, metric), { kph: 0 });
});

test('control messages', () => {
	assert.deepStrictEqual(controlMessage({ incline: -2 }, metric), { type: 'set', values: { Incline: '-2' } });
	assert.deepStrictEqual(controlMessage({ kph: 16.09344 }, imperial), { type: 'set', values: { MPH: '10' } });
	assert.deepStrictEqual(controlMessage({ resistance: 7.4 }, metric), { type: 'set', values: { Resistance: '7' } });
	assert.strictEqual(controlMessage({ cadence: 80 }, metric), null);
});
