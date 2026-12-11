var util = require('util');
var bleno = require('bleno');
var events = require('../../lib/events'),
    constants = require('../../settings');
let DEBUG = true;

function ControlPointCharacteristic(incline) {
    bleno.Characteristic.call(this, {
        uuid: '2AD9',
        properties: ['write'],
        descriptors: [
            new bleno.Descriptor({
                uuid: '2901',
                value: 'Gets or sets the treadmill incline.'
            })
        ]
    });    
}

util.inherits(ControlPointCharacteristic, bleno.Characteristic);

ControlPointCharacteristic.prototype.onWriteRequest = function (data, offset, withoutResponse, callback) {

if (DEBUG) {    
	console.log("Control Point Request Received : " + "0x" + data.toString('hex'));		
    }
	
	    
    if (offset) {
        
        callback(this.RESULT_ATTR_NOT_LONG);
        return;
    }
    else if (data.length < 2 || data.length > 3 ) {
        console.log("Message Invalid Length");  
        callback(this.RESULT_INVALID_ATTRIBUTE_LENGTH);
        return;
    }

    switch (data.readUInt8(0)) {

        case 3:

            //incline change request
            var incline = Math.round(data.readUInt8(1) * 0.1);

            maxinc = parseInt(constants.maxinc);
            mininc = parseInt(constants.mininc);

            if (incline > maxinc) { incline = maxinc; }
            if (incline < mininc) { incline = mininc; }


            if (incline !== this.incline) {
                this.incline = incline;
                console.log("Incline change request received :" + String(incline));
                events.fire('controlRequested', this)
                events.fire('changeReceived', this);
            }
            callback(this.RESULT_SUCCESS);

            break;

        case 4:

            // resistance change request
            var resistance = Math.round(data.readUInt8(1));

            maxres = parseInt(constants.maxres);
            minres = parseInt(constants.minres);            

            if (resistance > maxres) { resistance = maxres; }
            if (resistance < minres) { resistance = minres; }


            if (resistance !== this.resistance) {
                this.resistance = resistance;
                console.log("Resistance change request received :" + String(resistance));
                events.fire('controlRequested', this)
                events.fire('changeReceived', this);
            }
            callback(this.RESULT_SUCCESS);

            break;

            console.log("Not a valid control request");

            callback(this.RESULT_UNLIKELY_ERROR);

    }

       
};


util.inherits(ControlPointCharacteristic, bleno.Characteristic);
module.exports = ControlPointCharacteristic;
