# Zwifit

**Use your iFit® treadmill, elliptical or stepper (NordicTrack, ProForm and more) with Kinomap, Zwift and other training apps, including automatic incline control.**

Zwifit runs on a Raspberry Pi next to your machine. It reads the speed, incline, cadence and resistance from the machine's iFit console, then broadcasts them in the standard formats that training apps understand:

- **Bluetooth FTMS** (Fitness Machine Service), used by Zwift, Kinomap and most modern apps. Apps can also *change* the incline (and speed or resistance) as you follow a route.
- **Bluetooth RSC** (Running Speed and Cadence), for apps that only know footpods.
- **ANT+** with a USB stick: as a footpod, a bike cadence sensor, or a bike speed & cadence sensor.

It also has a web dashboard you can open on a phone, tablet or a screen on the Pi, with big live numbers, a keypad to set speed, incline or resistance, recorded routes, and every setting.

> **New here and not very technical?** Follow the step-by-step guide: **[Build your own Zwifit](docs/INSTALL.md)**. It starts from "what to buy" and needs no programming.

> **Disclaimer:** This project isn't associated with iFit, NordicTrack, ProForm, Zwift or Kinomap. Their trademarks are their own.

## What's new in 2.0

This is a modernised fork of [dawsontoth/zwifit](https://github.com/dawsontoth/zwifit), which was archived in 2021, with the features from two home-built Pis merged back in:

- **Treadmills *and* cross trainers / ellipticals / steppers**: choose the machine type in Settings. Cross trainers broadcast FTMS cross trainer data with cadence and resistance.
- **Apps can control the machine** through the FTMS control point: incline (including declines), treadmill speed and cross trainer resistance. You choose what's allowed, the limits, and a scale (e.g. ride every hill at 50%).
- **ANT+ broadcasting**, with the profile picked in Settings (footpod, bike cadence, or bike speed & cadence).
- **Debug log** that shows exactly what apps like Kinomap send and what Zwifit replies, in a live panel on the dashboard.
- **A new web UI**, rebuilt without a build step, and **simulator mode** to try everything without a machine.
- **Current software**: Node.js 22+, maintained Bluetooth and ANT+ libraries, a one-command Pi installer, and a systemd service in place of cron scripts.
- **Old settings carry over**: an existing `settings.conf` from the original zwifit (or the modified versions) is upgraded automatically.

## Kinomap compatibility

Zwifit makes an iFit treadmill, elliptical or stepper show up in **Kinomap** as a standard Bluetooth fitness machine, so **NordicTrack, ProForm and other iFit machines can be used with Kinomap** even though they don't support it out of the box.

| | Treadmill | Elliptical / cross trainer / stepper |
| --- | --- | --- |
| Shows up in Kinomap as | Treadmill (Bluetooth FTMS) | Cross trainer / elliptical (Bluetooth FTMS) |
| Speed, distance, time | ✅ | ✅ |
| Cadence | via the RSC or ANT+ footpod options | ✅ |
| Heart rate (from the machine's chest strap or grips) | ✅ | ✅ |
| **Automatic incline** as the video goes up and down hills | ✅ including declines, if your machine has them | ✅ |
| **Automatic resistance** | – | ✅ |
| Automatic speed (in coaching / training sessions) | ✅ can be switched off | – |

You stay in control: in **Settings → App control** you choose whether Kinomap may change the incline, speed or resistance, set the limits, and can scale the hills (e.g. 50% for gentler climbs). The **debug log** shows each request Kinomap sends and what Zwifit did with it, which makes it easy to see why something isn't moving.

To connect, see [Connecting apps](#connecting-apps). Zwifit works the same way with **Zwift**, and with other apps that support Bluetooth FTMS treadmills or cross trainers.

> Zwifit 1.x's incline control never worked reliably with Kinomap. 2.0 implements the FTMS control point properly (it replies to every request, handles *Request Control*, and supports declines). If you use Kinomap with Zwifit, please [tell us how it went](https://github.com/Tinpushers/zwifit/issues/new).

## Which machines work?

Zwifit talks to the machine's iFit console in one of two ways. **Which one your machine supports depends on its console and firmware, not just the model name**, so the honest answer is "try it". It costs nothing, and the [simulator](#try-it-without-a-machine) lets you get everything else ready first.

| Connection | Which machines | Notes |
| --- | --- | --- |
| **Bluetooth** (iFit Bluetooth module) | Many NordicTrack, ProForm and similar machines from about 2016–2020 that pair with the iFit app using a **4-character code shown on the console**. | The most reliable option. Pair once with `npm run enable-ble` (see [Bluetooth iFit machines](#bluetooth-ifit-machines)). |
| **WiFi** (iFit websocket) | Older WiFi iFit consoles that expose a websocket on port 80. | Later firmware closed this, so many WiFi machines refuse the connection. If Zwifit can't connect, try Bluetooth. |
| **Android touchscreen consoles** (roughly 2019 onwards, e.g. the X22i, S22i, 2450, Commercial series) | Usually **not** supported by Zwifit. | These need a different approach. See [QZ (qdomyos-zwift)](https://github.com/cagnulein/qdomyos-zwift) and its [companion app](https://github.com/cagnulein/QZCompanionNordictrackTreadmill), or [NordicFTMS](https://github.com/mikepugh/NordicFTMS). |

### Reported working

| Machine | Connection | Source |
| --- | --- | --- |
| ProForm 6.0 Sport treadmill | Bluetooth | [zwifit #25](https://github.com/dawsontoth/zwifit/issues/25) (after a console firmware update) |
| ProForm 8.0 treadmill | Bluetooth | [zwifit #22](https://github.com/dawsontoth/zwifit/issues/22) (speed fixed in the code since) |
| ProForm 545i treadmill | Bluetooth | [zwifit #25](https://github.com/dawsontoth/zwifit/issues/25) |
| ProForm 375 (no speed sensor) | Bluetooth | [zwifit #11](https://github.com/dawsontoth/zwifit/issues/11) |
| Freemotion 775 | Not stated | [zwifit #12](https://github.com/dawsontoth/zwifit/issues/12) |
| ProForm Cross Trainer 7.0 | Partly (incline only, 2021) | [zwifit #22](https://github.com/dawsontoth/zwifit/issues/22) |

### Reported not working

| Machine | Problem | Source |
| --- | --- | --- |
| ProForm Pro 5000 | WiFi connection refused | [zwifit #33](https://github.com/dawsontoth/zwifit/issues/33) |
| ProForm Hybrid Trainer | Bluetooth pairing fails ("checksum invalid") | [zwifit #18](https://github.com/dawsontoth/zwifit/issues/18) |
| Newer NordicTrack (Android console) | Pairing never starts | [zwifit #36](https://github.com/dawsontoth/zwifit/issues/36) |

**Got it working (or not) on your machine?** Please [open an issue](https://github.com/Tinpushers/zwifit/issues/new) with the brand, model, year, connection type and console firmware version, and we'll add it to these tables.

## Quick start (Raspberry Pi)

On a Raspberry Pi 3, 4, 5 or Zero 2 W running Raspberry Pi OS (Bookworm or newer), run:

```bash
curl -fsSL https://raw.githubusercontent.com/Tinpushers/zwifit/main/scripts/install-pi.sh | bash
```

Then open **http://zwifit.local:1337** (or `http://<your-pi's-hostname>.local:1337`) and go to **Settings**. The [step-by-step guide](docs/INSTALL.md) explains every step, including setting up the Pi.

<details>
<summary>Installing by hand, or on another Linux computer</summary>

You need Node.js 22 or newer, git, and the Bluetooth/USB build dependencies:

```bash
sudo apt-get install -y git build-essential bluetooth bluez libbluetooth-dev libudev-dev libusb-1.0-0-dev
git clone https://github.com/Tinpushers/zwifit.git
cd zwifit
npm install
sudo systemctl disable --now bluetooth        # Zwifit drives the Bluetooth chip itself
sudo setcap cap_net_raw,cap_net_admin+eip "$(readlink -f "$(which node)")"
npm start
```

The first run asks a few questions in the terminal. When run without a terminal (as a service), it starts with defaults and you configure it in the web UI.
</details>

## Try it without a machine

```bash
npm install
npm run simulate
```

Then open http://localhost:1337. A pretend machine follows whatever you (or a connected app) ask for. This works on Windows and macOS too; Bluetooth and ANT+ are skipped where they're not available.

## Using it

### The web UI

Open `http://<pi-name>.local:1337` on any device on your network.

- **Dashboard:** speed, incline, cadence, resistance, heart rate, distance and time. Tap speed, incline or resistance for a keypad to change it.
- **Routes:** write down or record a workout's incline changes.
- **Settings:** everything below, saved straight away.

With a touchscreen on the Pi, you can show the dashboard full screen in kiosk mode (see [the guide](docs/INSTALL.md#optional-a-screen-on-the-pi)).

### Connecting apps

- **Zwift (running):** on the pairing screen, choose the speed sensor and pick **Zwifit Treadmill**. Zwift reads speed and cadence; with **Let apps change the incline** on, Zwift's incline is sent to the treadmill.
- **Kinomap:** add your equipment (treadmill or elliptical/cross trainer), choose a Bluetooth connection, and pick **Zwifit Treadmill** or **Zwifit Cross Trainer**. Kinomap videos change the incline (and resistance on cross trainers) as you go.
- **ANT+ apps and watches:** choose an ANT+ profile in Settings and pair with the footpod or bike sensor as usual.

### Settings

| Section | What you can set |
| --- | --- |
| Machine | Treadmill or cross trainer, the Bluetooth name apps see, miles or kilometres |
| iFit | The console's IP address (blank = search), exit and power off when the machine is switched off |
| Speed & cadence | Speed offset and multiplier (calibration), cadence multiplier |
| Bluetooth | FTMS and RSC on or off |
| ANT+ | Off, footpod, bike cadence, or bike speed & cadence; device ID; step length; wheel circumference |
| App control (FTMS) | Whether apps may change incline / speed / resistance; min, max and step for each; incline and resistance scale; speed limits |
| Troubleshooting | Debug log |

Settings live in `settings.conf` (YAML) in the Zwifit folder. You can edit it by hand while Zwifit is stopped.

### Power off when the machine is switched off

Turn on **Settings → iFit → Exit when iFit disconnects**. When you switch the machine off, Zwifit exits with code 99 and the service the installer sets up powers the Pi off cleanly, protecting its SD card.

### Bluetooth iFit machines

If your machine pairs with the iFit app using a code on its console:

1. Stop the service: `sudo systemctl stop zwifit`
2. In the Zwifit folder (`cd ~/zwifit`), run `npm run setup` and answer **Bluetooth** to the connection question, entering the code shown on the console.
3. Run `npm run enable-ble` and follow the instructions. It briefly pretends to be your machine so the manufacturer's app can authorise Zwifit.
4. Start the service again: `sudo systemctl start zwifit`

## Troubleshooting

- **Apps don't see Zwifit.** Check the dashboard's **Apps** chip. "unavailable" means the Bluetooth library didn't install, so run the installer again and read its messages. Make sure the system Bluetooth service is off (`sudo systemctl disable --now bluetooth`), and that the app isn't still connected to the machine's own Bluetooth.
- **iFit shows offline.** Check the IP address in Settings, and give the machine a fixed IP in your router. Some consoles only accept connections once iFit has finished starting up, so wait a minute after switching on.
- **The incline doesn't change when the app asks.** Turn on **Settings → Troubleshooting → Debug log** and watch the live panel while the app runs. You should see `Control Point ← setTargetInclination (incline=…)` followed by `Sent to machine`. If nothing arrives from the app, check its equipment settings allow control. If Zwifit sends but the machine doesn't move, the debug log shows what the console replied. Download the log and attach it to an issue.
- **ANT+ says "no stick".** Plug the stick in directly or through a powered hub. The installer adds the USB permission rule; if you installed by hand, see `scripts/install-pi.sh`.
- **Logs:** `journalctl -u zwifit -f`

## Development

```bash
npm install
npm test             # unit tests (node:test), no hardware needed
npm run simulate     # run against a pretend machine
node app.js --debug  # start with the debug log on
```

- `app.js`: startup and wiring
- `src/machine.js`: live machine state, smoothing, time and distance
- `src/bluetooth/`: FTMS and RSC (`ftms/encode.js` is the pure, tested encoding)
- `src/ant/`: ANT+ broadcasting (`profiles.js` is the pure, tested encoding)
- `src/ifit/`: WiFi (`wifi.js`), Bluetooth (`ble/`) and simulator connections to iFit
- `src/api/`: web server and socket.io API
- `web/`: the web UI (plain HTML, CSS and JavaScript)

The original modified Pi images are kept for reference on the `original/treadmill` and `original/stepper` branches, and the 2023 control point version is on `master`.

## Credits and licence

- Original Zwifit by [Dawson Toth](https://github.com/dawsontoth/zwifit) and contributors (Bluetooth iFit support by RasPelikan, Pro-Form fixes by stevehine). MIT licence, see [LICENSE.md](LICENSE.md).
- ANT+ broadcasting began as [strideSpeedDistance](https://github.com/gallochri/strideSpeedDistance) by gallochri and uses [ant-plus](https://github.com/Loghorn/ant-plus). The `src/ant` folder is LGPL-3.0, see [src/ant/README.md](src/ant/README.md).
- Bluetooth via [@abandonware/bleno](https://github.com/abandonware/bleno) and [@abandonware/noble](https://github.com/abandonware/noble).
