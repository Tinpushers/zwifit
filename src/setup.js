'use strict';

/**
 * First-run questions, asked when there is no settings.conf yet. When there
 * is no terminal (e.g. running as a service) it saves the defaults instead,
 * and everything can be set from the web UI.
 */
const readline = require('node:readline/promises');
const settings = require('./settings');

module.exports = { firstRun };

async function firstRun() {
	if (!process.stdin.isTTY) {
		console.log('Setup: no settings yet. Using defaults; open the web UI to configure Zwifit.');
		settings.save();
		return true;
	}

	const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
	try {
		console.log('\nFirst time setup. You can change all of this later in the web UI.\n');
		const machine = await choose(rl, 'What kind of machine is it?', [
			['treadmill', 'Treadmill'],
			['crossTrainer', 'Cross trainer / elliptical / stepper']
		]);
		const metric = yes(await rl.question('Use metric units (km/h)? [Y/n] '), true);
		const ble = await choose(rl, 'How does the machine talk to iFit?', [
			['wifi', 'WiFi'],
			['ble', 'Bluetooth']
		]) === 'ble';

		const changes = {
			machineType: machine,
			metric,
			ble,
			antProfile: 'off',
			resistanceMin: machine === 'crossTrainer' ? 1 : 0
		};

		if (ble) {
			const code = (await rl.question('Switch on the machine, press its connect button and enter the 4 character code it shows: ')).trim();
			if (code.length !== 4) {
				console.log('The code must be exactly 4 characters. Run Zwifit again to retry.');
				return false;
			}
			changes.bleCode = code.substring(2, 4) + code.substring(0, 2);
		}
		else {
			changes.ip = (await rl.question('What is the IP address of the machine? (leave blank to search the network) ')).trim();
		}

		settings.update(changes);
		settings.save();

		if (ble) {
			showBleActivationMessage();
			return false;
		}
		return true;
	}
	finally {
		rl.close();
	}
}

function showBleActivationMessage() {
	console.log('\nNow run "npm run enable-ble" to give Zwifit access to your Bluetooth');
	console.log('machine, using the machine manufacturer\'s app. Then start Zwifit again.');
}

async function choose(rl, question, options) {
	console.log(question);
	options.forEach(([, label], i) => console.log(`  ${i + 1}) ${label}`));
	for (;;) {
		const answer = parseInt(await rl.question('> '), 10);
		if (answer >= 1 && answer <= options.length) {
			return options[answer - 1][0];
		}
	}
}

function yes(answer, fallback) {
	const a = answer.trim().toLowerCase();
	if (!a) return fallback;
	return ['y', 'yes', 'ja', 'oui', 'si', '1'].includes(a);
}

module.exports.showBleActivationMessage = showBleActivationMessage;

// "npm run setup": ask the questions again, e.g. to switch to a Bluetooth iFit machine.
if (require.main === module) {
	settings.load();
	firstRun().then(() => process.exit(0));
}
