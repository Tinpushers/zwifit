'use strict';

/**
 * Bluetooth LE peripheral: broadcasts the machine to apps such as Zwift and
 * Kinomap using the Fitness Machine Service (FTMS) and, optionally, the
 * Running Speed and Cadence service (RSC).
 */
const os = require('node:os');
const bus = require('../lib/bus');
const settings = require('../settings');
const machine = require('../machine');
const debug = require('../lib/debugLog');
const ftms = require('./ftms/encode');
const rsc = require('./rsc');

// Names for the debug log.
const NAMES = {
	[ftms.UUID.feature]: 'Fitness Machine Feature',
	[ftms.UUID.treadmillData]: 'Treadmill Data',
	[ftms.UUID.crossTrainerData]: 'Cross Trainer Data',
	[ftms.UUID.supportedInclinationRange]: 'Supported Inclination Range',
	[ftms.UUID.supportedResistanceRange]: 'Supported Resistance Range',
	[ftms.UUID.controlPoint]: 'Control Point',
	[ftms.UUID.status]: 'Machine Status',
	[rsc.UUID.measurement]: 'RSC Measurement',
	[rsc.UUID.feature]: 'RSC Feature'
};
const OP_NAMES = Object.fromEntries(Object.entries(ftms.OP).map(([name, op]) => [op, name]));
const RESULT_NAMES = Object.fromEntries(Object.entries(ftms.RESULT).map(([name, code]) => [code, name]));
// How often to log a sample of the data being streamed to apps.
const DATA_SAMPLE_MS = 5000;
let lastDataSample = 0;

const state = {
	available: false,
	poweredOn: false,
	advertising: false,
	clients: []
};

let bleno = null;
let services = [];
let ftmsData = null;
let ftmsStatus = null;
let rscMeasurement = null;

module.exports = {
	state,
	start,
	stop,
	// Exposed for tests.
	handleControlPoint
};

function start() {
	try {
		bleno = require('@abandonware/bleno');
	}
	catch (err) {
		console.warn(`Bluetooth: not available on this computer (${err.message.split('\n')[0]}). Continuing without it.`);
		return;
	}
	state.available = true;
	services = buildServices();
	if (!services.length) {
		console.log('Bluetooth: FTMS and RSC are both switched off in settings; nothing to broadcast.');
		return;
	}

	bleno.on('stateChange', onStateChange);
	bleno.on('advertisingStart', onAdvertisingStart);
	bleno.on('accept', address => {
		if (!state.clients.includes(address)) {
			console.log('Bluetooth: app connected', address);
			state.clients.push(address);
		}
		debug.log('bluetooth', `App connected: ${address}`);
	});
	bleno.on('disconnect', address => {
		console.log('Bluetooth: app disconnected', address);
		state.clients = state.clients.filter(a => a !== address);
		debug.log('bluetooth', `App disconnected: ${address}`);
	});
	bleno.on('mtuChange', mtu => debug.log('bluetooth', `MTU changed to ${mtu}`));
	bus.on('tick', notify);
	console.log(`Bluetooth: starting as "${settings.deviceName()}".`);
}

function stop() {
	if (!bleno) {
		return;
	}
	bus.off('tick', notify);
	try {
		bleno.stopAdvertising();
		// bleno can't disconnect on macOS.
		if (os.platform() !== 'darwin') {
			bleno.disconnect();
		}
	}
	catch (err) {
		console.error('Bluetooth:', err.message);
	}
}

function onStateChange(newState) {
	state.poweredOn = newState === 'poweredOn';
	if (!state.poweredOn) {
		console.log(`Bluetooth: adapter is ${newState}.`);
		bleno.stopAdvertising();
		state.advertising = false;
		return;
	}
	console.log('Bluetooth: adapter powered on.');
	const name = settings.deviceName();
	const uuids = services.map(s => s.uuid);
	if (typeof bleno.startAdvertisingWithEIRData === 'function' && os.platform() === 'linux') {
		const { advertisement, scanResponse } = advertisingData(name, uuids);
		bleno.startAdvertisingWithEIRData(advertisement, scanResponse);
	}
	else {
		bleno.startAdvertising(name, uuids);
	}
}

function onAdvertisingStart(error) {
	if (error) {
		console.error('Bluetooth: could not advertise:', error);
		return;
	}
	state.advertising = true;
	bleno.setServices(services, err => err && console.error('Bluetooth: could not set services:', err));
	console.log('Bluetooth: advertising.');
}

/**
 * Advertising packet: flags, service UUIDs and FTMS service data saying
 * "machine available" plus the machine type. The name goes in the scan
 * response so it has room.
 */
function advertisingData(name, uuids) {
	const parts = [Buffer.from([0x02, 0x01, 0x06])];
	const uuidBytes = uuids.flatMap(u => {
		const n = parseInt(u, 16);
		return [n & 0xFF, n >> 8];
	});
	parts.push(Buffer.from([uuidBytes.length + 1, 0x03, ...uuidBytes]));
	if (uuids.includes(ftms.UUID.service)) {
		const machineType = settings.isCrossTrainer() ? 0x02 : 0x01;
		parts.push(Buffer.from([0x06, 0x16, 0x26, 0x18, 0x01, machineType, 0x00]));
	}
	const nameBytes = Buffer.from(name, 'utf8').subarray(0, 29);
	return {
		advertisement: Buffer.concat(parts),
		scanResponse: Buffer.concat([Buffer.from([nameBytes.length + 1, 0x09]), nameBytes])
	};
}

/*
 Services.
 */

function buildServices() {
	const list = [];
	if (settings.values.broadcastFTMS) {
		list.push(buildFtmsService());
	}
	if (settings.values.broadcastRSC) {
		list.push(buildRscService());
	}
	return list;
}

function buildFtmsService() {
	const crossTrainer = settings.isCrossTrainer();
	const { Characteristic, PrimaryService } = bleno;

	ftmsData = new Characteristic(notifying(crossTrainer ? ftms.UUID.crossTrainerData : ftms.UUID.treadmillData));
	ftmsStatus = new Characteristic(notifying(ftms.UUID.status));

	let controlPointIndicate = null;
	const controlPoint = new Characteristic({
		uuid: ftms.UUID.controlPoint,
		properties: ['write', 'indicate'],
		onSubscribe(maxValueSize, updateValueCallback) {
			controlPointIndicate = updateValueCallback;
			debug.log('bluetooth', 'App subscribed to Control Point responses');
		},
		onUnsubscribe() {
			controlPointIndicate = null;
			debug.log('bluetooth', 'App unsubscribed from Control Point responses');
		},
		onWriteRequest(data, offset, withoutResponse, callback) {
			if (offset) {
				debug.log('bluetooth', `Control Point write at offset ${offset} rejected`, debug.hex(data));
				callback(this.RESULT_ATTR_NOT_LONG);
				return;
			}
			callback(this.RESULT_SUCCESS);
			const { request, response, status } = handleControlPoint(data);
			debug.log('bluetooth', `Control Point ← ${describeRequest(request)}`, {
				raw: debug.hex(data),
				reply: `${debug.hex(response)} (${RESULT_NAMES[response[2]] || response[2]})`,
				replySent: !!controlPointIndicate
			});
			if (controlPointIndicate) {
				controlPointIndicate(response);
			}
			else {
				debug.log('bluetooth', 'App has not subscribed to Control Point indications, so it will not see the reply');
			}
			if (status && ftmsStatus.updateValueCallback) {
				ftmsStatus.updateValueCallback(status);
				debug.log('bluetooth', 'Machine Status →', debug.hex(status));
			}
		}
	});

	const s = settings.values;
	const characteristics = [
		new Characteristic({ uuid: ftms.UUID.feature, ...read(ftms.UUID.feature, () => ftms.feature(s.machineType, { speed: s.controlSpeed, incline: s.controlIncline, resistance: s.controlResistance })) }),
		ftmsData,
		new Characteristic({
			uuid: ftms.UUID.supportedInclinationRange,
			...read(ftms.UUID.supportedInclinationRange, () => ftms.range(s.inclineMin, s.inclineMax, s.inclineStep))
		}),
		controlPoint,
		ftmsStatus
	];
	if (crossTrainer) {
		characteristics.splice(3, 0, new Characteristic({
			uuid: ftms.UUID.supportedResistanceRange,
			...read(ftms.UUID.supportedResistanceRange, () => ftms.range(s.resistanceMin, s.resistanceMax, s.resistanceStep))
		}));
	}
	return new PrimaryService({ uuid: ftms.UUID.service, characteristics });
}

function buildRscService() {
	const { Characteristic, PrimaryService } = bleno;
	rscMeasurement = new Characteristic(notifying(rsc.UUID.measurement));
	return new PrimaryService({
		uuid: rsc.UUID.service,
		characteristics: [
			rscMeasurement,
			new Characteristic({ uuid: rsc.UUID.feature, ...read(rsc.UUID.feature, () => rsc.feature()) })
		]
	});
}

/** Options for a readable characteristic whose value is computed on each read. */
function read(uuid, getValue) {
	return {
		properties: ['read'],
		onReadRequest(offset, callback) {
			const value = getValue();
			debug.log('bluetooth', `${nameOf(uuid)} read`, debug.hex(value));
			if (offset > value.length) {
				callback(this.RESULT_INVALID_OFFSET, null);
			}
			else {
				callback(this.RESULT_SUCCESS, value.subarray(offset));
			}
		}
	};
}

/** Options for a notify characteristic, logging (un)subscriptions. */
function notifying(uuid) {
	return {
		uuid,
		properties: ['notify'],
		onSubscribe(maxValueSize, updateValueCallback) {
			this.maxValueSize = maxValueSize;
			this.updateValueCallback = updateValueCallback;
			debug.log('bluetooth', `App subscribed to ${nameOf(uuid)}`);
		},
		onUnsubscribe() {
			this.maxValueSize = null;
			this.updateValueCallback = null;
			debug.log('bluetooth', `App unsubscribed from ${nameOf(uuid)}`);
		}
	};
}

function nameOf(uuid) {
	return NAMES[String(uuid).toUpperCase()] || uuid;
}

function describeRequest(req) {
	const name = OP_NAMES[req.op] || `unknown op 0x${(req.op ?? 0).toString(16)}`;
	const params = Object.entries(req)
		.filter(([k]) => k !== 'op' && k !== 'error')
		.map(([k, v]) => `${k}=${v}`)
		.join(', ');
	return `${name}${params ? ` (${params})` : ''}${req.error ? ` [${RESULT_NAMES[req.error]}]` : ''}`;
}

/*
 Control point.
 */

/**
 * Handles a control point write: validates it, clamps it to the machine's
 * limits, and asks iFit to make the change.
 * Returns the indication to send back and an optional status notification.
 */
function handleControlPoint(data) {
	const s = settings.values;
	const req = ftms.parseControlPoint(data);
	const respond = (result, status = null) => ({ request: req, response: ftms.controlPointResponse(req.op, result), status });

	if (req.error) {
		return respond(req.error);
	}
	switch (req.op) {
		case ftms.OP.requestControl:
		case ftms.OP.reset:
		case ftms.OP.startOrResume:
		case ftms.OP.stopOrPause:
			// iFit doesn't expose start/stop over its API, so just acknowledge.
			return respond(ftms.RESULT.success);

		case ftms.OP.setTargetSpeed: {
			if (settings.isCrossTrainer() || !s.controlSpeed) {
				debug.log('bluetooth', 'Speed request ignored: speed control is off in Settings');
				return respond(ftms.RESULT.notSupported);
			}
			const kph = Math.round(Math.min(Math.max(req.kph, s.speedMin), s.speedMax) * 10) / 10;
			console.log(`Bluetooth: app requested ${req.kph} km/h, setting ${kph} km/h.`);
			requestControl({ kph });
			return respond(ftms.RESULT.success, ftms.status(ftms.STATUS.targetSpeedChanged, kph));
		}

		case ftms.OP.setTargetInclination: {
			if (!s.controlIncline) {
				debug.log('bluetooth', 'Incline request ignored: incline control is off in Settings');
				return respond(ftms.RESULT.notSupported);
			}
			const incline = snap(req.incline * s.inclineScale, s.inclineMin, s.inclineMax, s.inclineStep);
			console.log(`Bluetooth: app requested ${req.incline}% incline, setting ${incline}%.`);
			requestControl({ incline });
			return respond(ftms.RESULT.success, ftms.status(ftms.STATUS.targetInclineChanged, incline));
		}

		case ftms.OP.setTargetResistance: {
			if (!settings.isCrossTrainer() || !s.controlResistance) {
				debug.log('bluetooth', 'Resistance request ignored: resistance control is off, or this is not a cross trainer');
				return respond(ftms.RESULT.notSupported);
			}
			const resistance = snap(req.resistance * s.resistanceScale, s.resistanceMin, s.resistanceMax, s.resistanceStep);
			console.log(`Bluetooth: app requested resistance ${req.resistance}, setting ${resistance}.`);
			const target = { resistance };
			const incline = inclineForResistance(resistance);
			if (incline !== null && incline !== lastMappedIncline) {
				// Only move the ramp when the mapped incline actually changes.
				lastMappedIncline = incline;
				target.incline = incline;
				debug.log('bluetooth', `Incline follows resistance: ${resistance} → ${incline}%`);
			}
			requestControl(target);
			return respond(ftms.RESULT.success, ftms.status(ftms.STATUS.targetResistanceChanged, resistance));
		}

		default:
			return respond(ftms.RESULT.notSupported);
	}
}

/**
 * With "incline follows resistance" on, maps a resistance level onto the
 * incline range: the lowest resistance gives the lowest incline and the
 * highest gives the highest. Returns null when the setting is off.
 */
function inclineForResistance(resistance) {
	const s = settings.values;
	if (!s.inclineFromResistance || !s.controlIncline || !settings.isCrossTrainer()) {
		return null;
	}
	const span = s.resistanceMax - s.resistanceMin;
	const fraction = span > 0 ? (resistance - s.resistanceMin) / span : 0;
	return snap(s.inclineMin + fraction * (s.inclineMax - s.inclineMin), s.inclineMin, s.inclineMax, s.inclineStep);
}

let lastMappedIncline = null;

function requestControl(target) {
	bus.emit('controlRequested', target);
}

/** Clamps to [min, max] and rounds to the nearest step. */
function snap(value, min, max, step) {
	const stepped = step > 0 ? Math.round(value / step) * step : value;
	// Tidy floating point noise, e.g. 2.5000000000000004.
	return Math.round(Math.min(Math.max(stepped, min), max) * 100) / 100;
}

/*
 Notifications.
 */

function notify(ramped) {
	const values = {
		kph: ramped.kph,
		incline: ramped.incline,
		cadence: ramped.cadence * settings.values.cadenceMultiplier,
		resistance: ramped.resistance,
		hr: ramped.hr,
		meters: machine.current.kilometers * 1000,
		seconds: machine.current.time
	};
	if (ftmsData && ftmsData.updateValueCallback) {
		const data = settings.isCrossTrainer()
			? ftms.crossTrainerData(values)
			: ftms.treadmillData(values);
		ftmsData.updateValueCallback(data);
		// A sample now and then, so the log shows what apps are being sent without flooding it.
		if (debug.enabled() && Date.now() - lastDataSample >= DATA_SAMPLE_MS) {
			lastDataSample = Date.now();
			debug.log('bluetooth', `${nameOf(ftmsData.uuid)} → ${values.kph.toFixed(1)} km/h, incline ${values.incline.toFixed(1)}%`
				+ (settings.isCrossTrainer() ? `, cadence ${Math.round(values.cadence)}, resistance ${Math.round(values.resistance)}` : ''),
			debug.hex(data));
		}
	}
	if (rscMeasurement && rscMeasurement.updateValueCallback) {
		rscMeasurement.updateValueCallback(rsc.measurement({
			kph: values.kph,
			cadence: values.cadence || rsc.cadenceFromSpeed(values.kph, settings.values.stepLength)
		}));
	}
}
