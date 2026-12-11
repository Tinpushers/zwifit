'use strict';

/**
 * Debug log of the conversation between Zwifit, connected apps (Kinomap,
 * Zwift...) and the iFit machine. Switch it on in Settings, with --debug, or
 * with ZWIFIT_DEBUG=1. Entries go to the console and to the web UI's
 * Debug log page, which keeps the most recent ones.
 */
const bus = require('./bus');

const MAX_ENTRIES = 500;
const entries = [];
let forced = false;
let settings = null;

module.exports = {
	log,
	enabled,
	entries: () => entries.slice(),
	clear,
	force: on => { forced = !!on; },
	hex
};

function enabled() {
	if (forced) {
		return true;
	}
	// Required lazily: settings requires the bus, and this is required early.
	settings = settings || require('../settings');
	return !!settings.values.debug;
}

/**
 * @param source e.g. 'bluetooth', 'ifit', 'ant'
 * @param message short human readable line
 * @param details optional extra data (shown on the Debug log page)
 */
function log(source, message, details) {
	if (!enabled()) {
		return;
	}
	const entry = { at: Date.now(), source, message, ...(details === undefined ? {} : { details }) };
	entries.push(entry);
	if (entries.length > MAX_ENTRIES) {
		entries.splice(0, entries.length - MAX_ENTRIES);
	}
	const extra = details === undefined ? '' : ' ' + (typeof details === 'string' ? details : JSON.stringify(details));
	console.log(`[debug ${source}] ${message}${extra}`);
	bus.emit('debugLog', entry);
}

function clear() {
	entries.length = 0;
}

/** "03 1e 00" for a Buffer. */
function hex(buf) {
	return Buffer.isBuffer(buf) ? buf.toString('hex').replace(/(..)(?!$)/g, '$1 ') : String(buf);
}
