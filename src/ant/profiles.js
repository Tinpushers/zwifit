'use strict';

/**
 * ANT+ broadcast profiles: how to describe the machine to ANT+ receivers.
 * Pure functions, so they can be tested without an ANT+ stick.
 *
 * Based on the strideSpeedDistance work by gallochri
 * (https://github.com/gallochri/strideSpeedDistance), rewritten from the
 * ANT+ device profiles. See ./README.md.
 */

const PROFILES = {
	// Stride-based Speed & Distance Monitor (a footpod).
	sdm: { label: 'Footpod (Stride Speed & Distance)', deviceType: 124, period: 8134 },
	// Bike cadence sensor: crank revolutions only.
	bikeCadence: { label: 'Bike Cadence', deviceType: 122, period: 8102 },
	// Combined bike speed & cadence sensor.
	bikeSpeedCadence: { label: 'Bike Speed & Cadence', deviceType: 121, period: 8086 }
};
const RF_FREQUENCY = 57;


/**
 * Counts whole revolutions (or strides) at a varying rate and records when
 * the last whole one happened, which is what ANT+ speed/cadence sensors send.
 */
class RevolutionCounter {
	constructor() {
		this.revolutions = 0; // fractional, keeps growing
		this.count = 0;       // whole revolutions
		this.eventTime = 0;   // seconds at the last whole revolution
	}

	/** Advance to `now` seconds at `perSecond` revolutions per second. */
	advance(perSecond, now, elapsed) {
		if (!(perSecond > 0) || !(elapsed > 0)) {
			return this;
		}
		this.revolutions += perSecond * elapsed;
		const whole = Math.floor(this.revolutions);
		if (whole > this.count) {
			this.count = whole;
			// Back-date the event to when the revolution actually completed.
			this.eventTime = now - (this.revolutions - whole) / perSecond;
		}
		return this;
	}

	/** Event time in 1/1024 s and count, both rolling over at 16 bits. */
	toAnt() {
		return {
			time: Math.floor(this.eventTime * 1024) & 0xFFFF,
			count: this.count & 0xFFFF
		};
	}
}

/**
 * Creates an encoder for a profile. Call `next(values, now)` once per channel
 * period with { kph, cadence } and the time in seconds; it returns the
 * 8-byte payload to broadcast.
 *
 * `cadence` is strides per minute for the footpod, and crank RPM for the bike profiles.
 */
function createEncoder(profile, { wheelCircumference = 2.096 } = {}) {
	if (!PROFILES[profile]) {
		throw new Error(`Unknown ANT+ profile "${profile}"`);
	}
	let lastNow = null;
	let messages = 0;
	let distance = 0; // metres
	const strides = new RevolutionCounter();
	const crank = new RevolutionCounter();
	const wheel = new RevolutionCounter();

	return {
		profile,
		next({ kph = 0, cadence = 0 }, now) {
			const elapsed = lastNow === null ? 0 : Math.max(0, now - lastNow);
			lastNow = now;
			const metersPerSecond = Math.max(0, kph) / 3.6;
			cadence = Math.max(0, cadence);
			messages++;

			switch (profile) {
				case 'sdm': {
					distance += metersPerSecond * elapsed;
					strides.advance(cadence / 60, now, elapsed);
					// Alternate page 1 (speed, distance, strides) and page 2 (cadence, speed).
					return messages % 2 === 1
						? sdmPage1(now, distance, metersPerSecond, strides.count)
						: sdmPage2(cadence, metersPerSecond);
				}
				case 'bikeCadence': {
					crank.advance(cadence / 60, now, elapsed);
					const c = crank.toAnt();
					return Buffer.from([
						0x00, 0xFF, 0xFF, 0xFF,
						c.time & 0xFF, c.time >> 8,
						c.count & 0xFF, c.count >> 8
					]);
				}
				case 'bikeSpeedCadence': {
					crank.advance(cadence / 60, now, elapsed);
					wheel.advance(wheelCircumference > 0 ? metersPerSecond / wheelCircumference : 0, now, elapsed);
					const c = crank.toAnt();
					const w = wheel.toAnt();
					return Buffer.from([
						c.time & 0xFF, c.time >> 8,
						c.count & 0xFF, c.count >> 8,
						w.time & 0xFF, w.time >> 8,
						w.count & 0xFF, w.count >> 8
					]);
				}
			}
		}
	};
}

/** SDM data page 1: time, distance, instantaneous speed and stride count. */
function sdmPage1(now, distance, metersPerSecond, strideCount) {
	const timeFrac = Math.floor((now % 1) * 200);        // 1/200 s
	const timeInt = Math.floor(now) % 256;               // s
	const distInt = Math.floor(distance) % 256;          // m
	const distFrac = Math.floor((distance % 1) * 16);    // 1/16 m
	const { int: speedInt, frac: speedFrac } = speed(metersPerSecond);
	return Buffer.from([
		0x01,
		timeFrac,
		timeInt,
		distInt,
		(distFrac << 4) | speedInt,
		speedFrac,
		strideCount % 256,
		0x00 // update latency
	]);
}

/** SDM data page 2: cadence (strides/min), speed and status. */
function sdmPage2(cadence, metersPerSecond) {
	const cadenceInt = Math.min(Math.floor(cadence), 255);
	const cadenceFrac = Math.floor((cadence % 1) * 16);  // 1/16 strides/min
	const { int: speedInt, frac: speedFrac } = speed(metersPerSecond);
	// Status: location laces, battery OK, health OK, use state active/inactive.
	const status = metersPerSecond > 0 ? 0x01 : 0x00;
	return Buffer.from([
		0x02,
		0xFF,
		0xFF,
		cadenceInt,
		(cadenceFrac << 4) | speedInt,
		speedFrac,
		0xFF,
		status
	]);
}

/** Speed as a 4-bit integer m/s and 1/256 m/s fraction. */
function speed(metersPerSecond) {
	const capped = Math.min(Math.max(metersPerSecond, 0), 15.99);
	return {
		int: Math.floor(capped),
		frac: Math.floor((capped % 1) * 256)
	};
}

module.exports = { PROFILES, RF_FREQUENCY, createEncoder, RevolutionCounter };
