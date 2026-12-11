let util = require('util'),
	bleno = require('bleno');

function InclineDataCharacteristic() {
	InclineDataCharacteristic.super_.call(this, {
		uuid: '2AD5',
		properties: ['read'],
		value: null,
		descriptors: []
	});
}

util.inherits(InclineDataCharacteristic, bleno.Characteristic);

module.exports = InclineDataCharacteristic;

InclineDataCharacteristic.prototype.onReadRequest = function (offset, callback) {

	if (exports.stats !== undefined) {
		var maxinc = parseInt(exports.stats["Maximum Incline"]) * 10;
		var mininc = parseInt(exports.stats["Minimum Incline"]) * 10;		
		console.log("test data :" + exports.stats["Maximum Incline"]);
	} else {
		var maxinc = 0, mininc = 0;
	}	

	//create a buffer value using signed integers to allow for -ve numbers
	const data = Buffer.alloc(7)
	data.writeIntLE(mininc,0,2) // minimum inclination * 10
	data.writeIntLE(maxinc,2,3) // maximum inclination * 10
	data.writeIntLE(10,4,2) // minimum increment * 10
	
	let result = this.RESULT_SUCCESS;
	
	if (offset > data.length) {
		result = this.RESULT_INVALID_OFFSET;
		data = null;
	}
	callback(result, data);
};

module.exports = InclineDataCharacteristic;