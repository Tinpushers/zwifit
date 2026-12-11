'use strict';

/**
 * Translation between iFit's WiFi values and Zwifit's own.
 */

module.exports = { parseValues, controlMessage, number };

/**
 * Turns iFit values into changes for the machine state.
 * @param values e.g. { KPH: '8.0', Incline: '2.0', 'Chest Pulse': '120', RPM: '60' }
 * @param settings the current settings (for units and speed adjustments)
 */
function parseValues(values, settings) {
	const changes = {};

	// The console reports speed in its own units; prefer the one matching the settings.
	const preferred = settings.metric ? ['KPH', 'MPH'] : ['MPH', 'KPH'];
	const key = preferred.find(k => values[k] !== undefined);
	if (key) {
		let speed = number(values[key]);
		if (speed < 0.1) {
			speed = 0;
		}
		else {
			speed = (speed + (settings.speedOffset || 0)) * (settings.speedMultiplier || 1);
		}
		changes[key.toLowerCase()] = Math.max(0, speed);
	}
	if (values.Incline !== undefined) {
		changes.incline = number(values.Incline);
	}
	if (values['Chest Pulse'] !== undefined) {
		changes.hr = number(values['Chest Pulse']);
	}
	else if (values.Pulse !== undefined) {
		changes.hr = number(values.Pulse);
	}
	// Treadmills report "Cadence"; ellipticals and steppers report "RPM".
	if (values.RPM !== undefined) {
		changes.cadence = number(values.RPM);
	}
	else if (values.Cadence !== undefined) {
		changes.cadence = number(values.Cadence);
	}
	if (values.Resistance !== undefined) {
		changes.resistance = number(values.Resistance);
	}
	return changes;
}

/** Builds the message asking the console to change speed, incline or resistance. */
function controlMessage(target, settings) {
	const values = {};
	if (target.kph !== undefined) {
		if (settings.metric) {
			values.KPH = String(round(target.kph));
		}
		else {
			values.MPH = String(round(target.kph / 1.609344));
		}
	}
	else if (target.mph !== undefined) {
		if (settings.metric) {
			values.KPH = String(round(target.mph * 1.609344));
		}
		else {
			values.MPH = String(round(target.mph));
		}
	}
	if (target.incline !== undefined) {
		values.Incline = String(round(target.incline));
	}
	if (target.resistance !== undefined) {
		values.Resistance = String(Math.round(target.resistance));
	}
	return Object.keys(values).length ? { type: 'set', values } : null;
}

function number(value) {
	const n = parseFloat(value);
	return Number.isFinite(n) ? n : 0;
}

function round(n) {
	return Math.round(n * 10) / 10;
}
