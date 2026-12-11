'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { reachable } = require('../src/ifit/wifi')._private;

test('reachable: true when something accepts connections', async () => {
	const server = net.createServer(sock => sock.destroy());
	await new Promise(r => server.listen(0, '127.0.0.1', r));
	try {
		assert.strictEqual(await reachable('127.0.0.1', server.address().port, 2000), true);
	}
	finally {
		server.close();
	}
});

test('reachable: false when nothing is listening', async () => {
	// Grab a free port, then close it so nothing listens there.
	const server = net.createServer();
	await new Promise(r => server.listen(0, '127.0.0.1', r));
	const { port } = server.address();
	await new Promise(r => server.close(r));
	assert.strictEqual(await reachable('127.0.0.1', port, 2000), false);
});
