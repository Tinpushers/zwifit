

let util = require('util'),
	utils = require('../../lib/utils'),
	convertBase = require('../../lib/convertBase'),
	bleno = require('bleno');

// 32-bit feature flags
featureFlags = {
	AverageSpeedSupported: false,
	CadenceSupported: true,
	TotalDistanceSupported: true,
	InclinationSupported: true,
	ElevationGainSupported: false,
	PaceSupported: false,
	StepCountSupported: true,
	ResistanceLevelSupported: true,
	StrideCountSupported: true,
	ExpendedEnergySupported: false,
	HeartRateSupported: true,
	MetabolicEquivalentSupported: false,
	ElapsedTimeSupported: false,
	RemainingTimeSupported: false,
	PowerMeasureMentSupported: false,
	ForceOnBeltAndPowerOutputSupported: false,
	UserDataRetentionSupported: false
	
};

targetSettingFlags = {
	SpeedTargetSettingSupported: false,
	InclinationTargetSettingSupported: true,
	ResistanceTargetSettingSupported: true,
	PowerTargetSettingSupported: false,
	HeartRateTargetSettingSupported: false,
	TargetedExpendedEnergyConfigurationSupported: false,
	TargetedStepNumberConfigurationSupported: false,
	TargetedStrideNumberConfigurationSupported: false,
	TargetedDistanceConfigurationSupported: false,
	TargetedTrainingTimeConfigurationSupported: false,
	TargetedTimeInTwoHeartRateZonesConfigurationSupported: false,
	TargetedTimeInThreeHeartRateZonesConfigurationSupported: false,
	TargetedTimeInFiveHeartRateZonesConfigurationSupported: false,
	IndoorBikeSimulationParametersSupported: false,
	WheelCircumferenceConfigurationSupported: false,
	SpinDownControlSupported: false,
	TargetedCadenceConfigurationSupported: false
};

// pad out the flags to take account of unsused ones (ie 17-32)

let i = 0;
while (Object.keys(featureFlags).length < 32) {
	featureFlags['ReservedForFutureUse' + String(i)] = true;
	i++;	
}

i = 0;
while (Object.keys(targetSettingFlags).length < 32) {
	targetSettingFlags['ReservedForFutureUse' + String(i)] = true;
	i++;
}

let feature = Buffer.alloc(8);
feature.writeUint32LE(utils.convertFlags(featureFlags), 0);
feature.writeUint32LE(utils.convertFlags(targetSettingFlags), 4);


function TreadmillFeatureCharacteristic() {
	TreadmillFeatureCharacteristic.super_.call(this, {
		uuid: '2ACC',
		properties: ['read'],
		value: null,
		descriptors: []
	});
}

util.inherits(TreadmillFeatureCharacteristic, bleno.Characteristic);

TreadmillFeatureCharacteristic.prototype.onReadRequest = function(offset, callback) {
	
	let result = this.RESULT_SUCCESS,
		data = feature;
	if (offset > data.length) {
		result = this.RESULT_INVALID_OFFSET;
		data = null;
	}
	callback(result, data);
	
	
};

module.exports = TreadmillFeatureCharacteristic;