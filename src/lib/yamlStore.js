'use strict';

const fs = require('node:fs');
const yaml = require('js-yaml');

/** Reads and writes a YAML file holding a single value. */
module.exports = function yamlStore(file, fallback) {
	return {
		read() {
			try {
				return fs.existsSync(file) ? (yaml.load(fs.readFileSync(file, 'utf8')) ?? fallback) : fallback;
			}
			catch (err) {
				console.error(`Could not read ${file}: ${err.message}`);
				return fallback;
			}
		},
		write(value) {
			fs.writeFileSync(file, yaml.dump(value), 'utf8');
		}
	};
};
