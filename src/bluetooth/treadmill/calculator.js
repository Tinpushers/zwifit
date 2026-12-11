let utils = require('../../lib/utils');

exports.calculateBuffer = calculateBuffer;

// console.log((calculateBuffer({
//  kph: 9.65,
//  hr: 180,
//  incline: 3
// }).toString('hex')));

function calculateBuffer(args) {
	let kph = args.kph,
		hr = args.hr,
		cadence = args.cadence,
		resistance = args.resistance,
		incline = args.incline * 10;

	let kilometersPerHour = kph,
		kilometersPerHourRounded = Math.round(kilometersPerHour * 100),
		inclineRounded = Math.round(incline * 10),
		degrees = incline ? (Math.atan(incline / 100) * 180 / Math.PI) : 0,
		degreesRounded = Math.round(degrees * 10),
		flags = {
			InstantaneousSpeed: false,  // false (present) / true (not present)
			AverageSpeedPresent: false,
			TotalDistancePresent: false,
			StepCountPresent: true,
			StrideCountPresent: false,
			ElevationGainPresent: false,
			InclinationAndRampAngle: true,
			ResistanceLevel: true,
			InstantaneousPower: false,
			AveragePowerPresent: false,
			ExpendedEnergyPresent: false,
			HeartRatePresent: !!hr,
			MetabolicEquivalentPresent: false,
			ElapsedTimePresent: false,
			RemainingTimePresent: false,
			MovementDirection: false  // false (forward) / true (backward)
		};

	
	let buffer = utils
		.bufferHelper()
		.write(16, utils.convertFlags(flags))
		.write(8, 0) // not used
		.write(16, kilometersPerHourRounded) // instantaneous speed		
		.write(16, cadence) // rpm/cadence
		.write(16, 0xFFFF) // steps per minute (cadence) use 0xFFFF if not present
		.write(16, incline) // inclination
		.write(16, incline) // ramp angle  use 0x7FFF if ramp angle cannot be calculated
		.write(16, resistance); // resistance level


	

	if (hr) {
		buffer.write(8, hr);
	}

	return buffer.finish();
}
