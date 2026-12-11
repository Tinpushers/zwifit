'use strict';

/**
 * A pretend iFit machine, for trying Zwifit without one: `npm run simulate`.
 * It follows control requests from apps and the web UI, and drifts cadence
 * and heart rate so the outputs have something to show.
 */
const bus = require('../lib/bus');
const settings = require('../settings');

const state = {
	connected: false,
	simulated: true,
	values: {}
};

const target = { kph: 0, incline: 0, resistance: 0 };
let timer = null;
let t = 0;

module.exports = { state, connect, disconnect };

function connect() {
	const s = settings.values;
	target.kph = s.machineType === 'crossTrainer' ? 9 : 8;
	target.incline = 1;
	target.resistance = s.machineType === 'crossTrainer' ? Math.max(s.resistanceMin, 5) : 0;
	state.connected = true;
	bus.on('controlRequested', onControl);
	timer = setInterval(step, 1000);
	console.log('iFit: SIMULATOR running (no real machine).');
	step();
}

function disconnect() {
	clearInterval(timer);
	bus.off('controlRequested', onControl);
	state.connected = false;
}

function onControl(req) {
	require('../lib/debugLog').log('ifit', 'Simulator received', req);
	if (req.kph !== undefined) target.kph = req.kph;
	if (req.mph !== undefined) target.kph = req.mph * 1.609344;
	if (req.incline !== undefined) target.incline = req.incline;
	if (req.resistance !== undefined) target.resistance = req.resistance;
}

function step() {
	t++;
	const crossTrainer = settings.values.machineType === 'crossTrainer';
	const wobble = Math.sin(t / 7);
	const kph = Math.max(0, target.kph + (target.kph ? wobble * 0.2 : 0));
	const changes = {
		kph,
		incline: target.incline,
		hr: Math.round(110 + kph * 4 + wobble * 3),
		// Cross trainers report RPM; treadmills report steps per minute.
		cadence: kph ? Math.round(crossTrainer ? 55 + kph + wobble * 2 : 150 + kph * 2 + wobble * 2) : 0
	};
	if (crossTrainer) {
		changes.resistance = target.resistance;
	}
	state.values = {
		KPH: kph.toFixed(1),
		Incline: String(target.incline),
		'Chest Pulse': String(changes.hr),
		[crossTrainer ? 'RPM' : 'Cadence']: String(changes.cadence),
		...(crossTrainer ? { Resistance: String(target.resistance) } : {})
	};
	bus.emit('changeReceived', changes);
}
