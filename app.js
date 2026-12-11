#!/usr/bin/env node
'use strict';

/**
 * Zwifit: reads a treadmill or cross trainer through iFit and broadcasts it to
 * apps over Bluetooth (FTMS/RSC) and ANT+.
 *
 *   npm start            run normally
 *   npm run simulate     run with a pretend machine (no iFit needed)
 */
const { spawn } = require('node:child_process');
const bus = require('./src/lib/bus');
const settings = require('./src/settings');
const machine = require('./src/machine');
const setup = require('./src/setup');

const TICK_MS = 250;
const simulate = process.argv.includes('--simulate') || process.env.ZWIFIT_SIMULATE === '1';
if (process.argv.includes('--debug') || process.env.ZWIFIT_DEBUG === '1') {
	require('./src/lib/debugLog').force(true);
}

main().catch(err => {
	console.error(err);
	process.exit(1);
});

async function main() {
	if (process.env.ZWIFIT_START_DELAY) {
		// Restarted from the web UI: let the old process release the hardware and port first.
		await new Promise(resolve => setTimeout(resolve, Number(process.env.ZWIFIT_START_DELAY)));
		delete process.env.ZWIFIT_START_DELAY;
	}
	console.log('Welcome to Zwifit!');

	if (!settings.load()) {
		if (!await setup.firstRun()) {
			return;
		}
	}
	if (settings.values.ble && !settings.values.bleActivation && !simulate) {
		setup.showBleActivationMessage();
		return;
	}
	console.log(`Machine: ${settings.values.machineType === 'crossTrainer' ? 'cross trainer' : 'treadmill'}, Bluetooth name "${settings.deviceName()}".`);

	const bluetooth = require('./src/bluetooth');
	const ant = require('./src/ant');
	const ifit = simulate
		? require('./src/ifit/simulator')
		: settings.values.ble
			? require('./src/ifit/ble')
			: require('./src/ifit/wifi');
	// The Bluetooth iFit module calls its state `current`.
	ifit.state = ifit.state || ifit.current;

	// One clock drives time/distance, smoothing and Bluetooth notifications.
	const ticker = setInterval(() => bus.emit('tick', machine.tick()), TICK_MS);

	bluetooth.start();
	ant.start();

	const exitOnDisconnect = settings.values.shutdownOnDisconnect || !!process.env.SHUTDOWN_ONDISCONNECT;
	ifit.connect(exitOnDisconnect ? () => shutdown(99) : undefined);

	require('./src/api').start({ bluetooth, ant, ifit }, restart);

	process.on('SIGINT', () => shutdown(0));
	process.on('SIGTERM', () => shutdown(0));

	let shuttingDown = false;

	function shutdown(code) {
		if (shuttingDown) {
			return;
		}
		shuttingDown = true;
		console.log('Shutting down...');
		clearInterval(ticker);
		for (const part of [ifit, ant, bluetooth]) {
			try {
				(part.disconnect || part.stop)?.call(part);
			}
			catch (err) {
				console.error(err.message);
			}
		}
		// Give Bluetooth and ANT+ a moment to let go of the hardware.
		setTimeout(() => process.exit(code), 1000);
	}

	/**
	 * Restart to pick up settings such as the machine type. Under systemd
	 * (INVOCATION_ID is set) exiting is enough; it starts us again.
	 */
	function restart() {
		if (!process.env.INVOCATION_ID) {
			const child = spawn(process.execPath, process.argv.slice(1), {
				detached: true,
				stdio: 'inherit',
				env: { ...process.env, ZWIFIT_START_DELAY: '2000' }
			});
			child.unref();
		}
		shutdown(0);
	}
}
