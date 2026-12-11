# ANT+ broadcaster

Sends the machine's speed and cadence over ANT+ using a Garmin USB2 or USB-m ANT+ stick, so that watches, head units and apps that read ANT+ sensors can use it.

Choose the profile on the web UI's **Settings** page:

| Profile | ANT+ device type | Good for |
| --- | --- | --- |
| Footpod (Stride Speed & Distance) | 124 | Treadmills. Zwift, watches. |
| Bike Cadence | 122 | Cross trainers/steppers in apps that want a cadence sensor. |
| Bike Speed & Cadence | 121 | Cross trainers/steppers in apps that want speed and cadence. Speed is converted to wheel revolutions with the wheel circumference setting. |

Set a different **ANT+ device ID** on each machine if you have more than one, so receivers can tell them apart.

On Linux the stick needs USB permission for the user running Zwifit. `scripts/install-pi.sh` adds a udev rule for this.

## Credits and licence

The ANT+ broadcasting began as [strideSpeedDistance](https://github.com/gallochri/strideSpeedDistance) by gallochri ([article](https://gallochri.com/2020/05/universal-treadmill-speed-sensor-for-zwift-with-ant-stick-and-raspberry-pi/)), which uses [ant-plus](https://github.com/Loghorn/ant-plus). This folder is licensed under the GNU LGPL v3 (see `LICENSE`). The rest of Zwifit is MIT.
