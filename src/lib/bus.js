'use strict';

/**
 * The app-wide event bus.
 *
 * Events:
 *  - 'changeReceived' (changes)  The machine reported new values, e.g. { kph, incline, cadence, resistance, hr }.
 *  - 'controlRequested' (target) An app or the web UI wants to change the machine, e.g. { kph }, { incline }, { resistance }.
 *  - 'settingsChanged' (keys)    Settings were updated and saved.
 */
const { EventEmitter } = require('node:events');

const bus = new EventEmitter();
bus.setMaxListeners(50);

module.exports = bus;
