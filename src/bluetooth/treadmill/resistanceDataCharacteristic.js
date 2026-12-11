let util = require('util'),
	bleno = require('bleno'),
	constants = require('../../settings');

function ResistanceDataCharacteristic() {
	ResistanceDataCharacteristic.super_.call(this, {
		uuid: '2AD6',
		properties: ['read'],
		value: null,
		descriptors: []
	});
}

util.inherits(ResistanceDataCharacteristic, bleno.Characteristic);


ResistanceDataCharacteristic.prototype.onReadRequest = function (offset, callback) {


	maxres = parseInt(constants.maxres) * 10;
	minres = parseInt(constants.minres) * 10;
	minstepres = parseInt(constants.minstepres) * 10;
	minres = 10;

	//create a buffer value using signed integers to allow for -ve numbers
	const data = Buffer.alloc(7)
	data.writeIntLE(minres, 0, 2) // minimum resistance
	data.writeIntLE(maxres, 2, 3) // maximum resistance
	data.writeIntLE(minstepres, 4, 2) // minimum increment

	let result = this.RESULT_SUCCESS;

	if (offset > data.length) {
		result = this.RESULT_INVALID_OFFSET;
		data = null;
	}
	callback(result, data);
};

module.exports = ResistanceDataCharacteristic;