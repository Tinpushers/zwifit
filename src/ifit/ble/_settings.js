'use strict';

/**
 * The Bluetooth iFit code predates the settings module and reads and writes
 * settings as plain properties (settings.bleCode = ...; settings.save()).
 * This keeps that working on top of the current settings module.
 */
const store = require('../../settings');

module.exports = new Proxy(store.values, {
	get(target, key) {
		if (key === 'save') return () => store.save();
		if (key === 'load') return () => store.load();
		return target[key];
	}
});
