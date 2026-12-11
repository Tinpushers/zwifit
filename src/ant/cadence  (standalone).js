'use strict';
const DEBUG = false;
const Ant = require('../../node_modules/ant-plus/build/ant');
let utils = require('../lib/utils');
const stick = new Ant.GarminStick2();

let callAmount = 0;
process.on('SIGINT', function () {
    if (callAmount < 1) {
       	stick.write(Ant.Messages.unassignChannel(this.channel));
		stick.detach_all();
        setTimeout(() => process.exit(0), 1000);
    }
    callAmount++;
});

let StrideSpeedDistance = function () {
    const channel = 0;
    const deviceId = 888;
    stick.on('startup', function () {
        console.log('StartUp');
        console.log('Stick Max Channels:', stick.maxChannels);
        console.log('Stick can Scan:', stick.canScan);
        stick.write(Ant.Messages.assignChannel(channel, 'transmit'));
        stick.write(Ant.Messages.setDevice(channel, deviceId, 122, 1));
        stick.write(Ant.Messages.setFrequency(channel, 57));
        stick.write(Ant.Messages.setPeriod(channel, 8102))  //cadence
		//stick.write(Ant.Messages.setPeriod(channel, 8134));  //SSD
        stick.write(Ant.Messages.openChannel(channel));
        console.log('Cadence sensor started');
		this.channel = channel;
    });
    stick.on('shutdown', function () { console.log('ANT+ shutdown'); });

    if (!stick.open()) {
        console.log('ANT+ USB stick not found!');
		process.exit(0);
		
    }

    this.stick = stick;
    this.channel = channel;
    this.event_count = 0;
	this.cadence_count = 0;
	this.rev_count = 0;

};

StrideSpeedDistance.prototype.broadcast = function (time_int, time_fractional, distance_int, byte4dec, speed_fractional,
                                                    stride, cadence, byte4dec2, calories) {
    this.event_count++;
	this.rev_count ++;
    
    // Page 1 optional Bytes
    //time_fractional = 0x00;                             // 1 Set to 0x00 when unused
    //time_int = 0x00;                                    // 2 Set to 0x00 when unused
    //distance_int = 0x00;                                // 3 Set to 0x00 when unused
    // Byte 4 is optional set to 0x00 in start.js
    // speed_fractional = 0x00;  
(60 / cadence)* 1024
	
	if (this.rev_count > 65535) {this.rev_count = 0;}
	//cadence_int = (cadence/60)*1024;
	this.cadence_count += Math.floor((60 / cadence)* 1024);
	if (this.cadence_count > 65535) {this.cadence_count = 0;}
	var msb = getMsb(this.cadence_count);
	var lsb = getLsb(this.cadence_count)
	var revMsb = getMsb(Math.floor(this.rev_count));
	var revLsb = getLsb(Math.floor(this.rev_count));


    let pag1 = [];
    pag1.push(this.channel);                                 // channel
    pag1.push(0x00);                                         // 0 Data Page Number
    pag1.push(0xFF);                                         // 1 Reserved
    pag1.push(0xFF);                             			// 2 Reserved
    pag1.push(0xFF);                             			// 3 Reserved
    pag1.push(lsb);                             			// 4 Bike Cadence Event Time (LSB)
    pag1.push(msb);                             			// 5 Bike Cadence Event Time (MSB)
    pag1.push(revLsb);                                         // 6 Cumulative Cadence Revolution Count (LSB)
    pag1.push(revMsb);                                         // 7 Cumulative Cadence Revolution Count (MSB)

    let pag2 = [];
    pag2.push(this.channel);                                 // channel
    pag2.push(0x01);                                         // 0 Data Page Number
    pag2.push(0xFF);                                         // 1 Reserved
    pag2.push(0xFF);                             			// 2 Reserved
    pag2.push(0xFF);                             			// 3 Reserved
    pag2.push(lsb);                             			// 4 Bike Cadence Event Time (LSB)
    pag2.push(msb);                             			// 5 Bike Cadence Event Time (MSB)
    pag2.push(revLsb);                                         // 6 Cumulative Cadence Revolution Count (LSB)
    pag2.push(revMsb);                                         // 7 Cumulative Cadence Revolution Count (MSB)

    
		this.stick.write(Ant.Messages.buildMessage(pag1, 0x4E)); //ANT_BROADCAST_DATA
        this.stick.write(Ant.Messages.buildMessage(pag2, 0x4E)); //ANT_BROADCAST_DATA
	

    if (DEBUG){
        console.log("Event: %s \t Stride Count: %s \t Distance Integer: %s m \t Time Integer: \t",
            this.event_count, stride, distance_int,time_int);
        console.log(Ant.Messages.buildMessage(pag1, 0x4E));
        console.log(Ant.Messages.buildMessage(pag2, 0x4E));
    }
}

function getMsb(value) {
	
	var cad_string = value.toString(16);	
	var msb = cad_string.substring(0, cad_string.length -2);
	if (msb.length < 2) {return "0x0" + msb;} else {return "0x" + msb;}
	
}

function getLsb(value) {
	
	var cad_string = value.toString(16);
	
	return "0x" + cad_string.substring(cad_string.length - 2);
	
}

module.exports.StrideSpeedDistance = StrideSpeedDistance;
