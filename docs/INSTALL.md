# Build your own Zwifit

This guide takes you from nothing to a working Zwifit, one step at a time. You don't need to know how to program. If you can install an app and copy and paste, you can do this. Allow about an hour, most of it waiting.

**What you'll end up with:** a small Raspberry Pi computer that sits next to your treadmill, elliptical or stepper, switches on by itself, and lets Zwift, Kinomap and other apps see your machine. Kinomap and Zwift can then move the incline for you.

---

## 1. What you need

| Item | Notes | Rough cost |
| --- | --- | --- |
| **A Raspberry Pi** | A **Pi 4** or **Pi 3B+** is ideal. A Pi 5 or **Pi Zero 2 W** also work. ⚠️ The original **Pi Zero W** and Pi 1 are too old. | £35–60 |
| **Power supply for that Pi** | Use the official one; cheap ones cause random problems. | £8–12 |
| **microSD card**, 16 GB or bigger | A good brand (SanDisk, Samsung). | £5–10 |
| **A case** | Optional, but keeps dust and sweat out. | £5 |
| **A computer** | Windows, Mac or Linux, with an SD card slot or a USB card reader. Only needed for setting up. | – |
| **Your iFit machine** connected to your home WiFi, or with iFit Bluetooth | See [Which machines work?](../README.md#which-machines-work) | – |
| **ANT+ USB stick** (optional) | Only if you want ANT+ (e.g. for a Garmin watch or older apps). A Garmin USB2 or USB-m stick, or a compatible clone. | £15–30 |

A starter kit (Pi + power supply + case + SD card) is often the easiest buy.

---

## 2. Put Raspberry Pi OS on the SD card

1. On your computer, download and install **Raspberry Pi Imager** from <https://www.raspberrypi.com/software/>.
2. Put the microSD card in your computer and open Raspberry Pi Imager.
3. Click **Choose Device** and pick your Pi model.
4. Click **Choose OS** → **Raspberry Pi OS (other)** → **Raspberry Pi OS Lite (64-bit)**.
   *("Lite" has no desktop, which is all Zwifit needs. If you want a screen on the Pi showing the dashboard, choose the normal **Raspberry Pi OS (64-bit)** instead.)*
5. Click **Choose Storage** and pick your SD card. **Double-check it's the SD card**, as it will be wiped.
6. Click **Next**. When asked *"Would you like to apply OS customisation settings?"*, click **Edit Settings** and fill in:
   - **General** tab:
     - ✅ **Set hostname:** `zwifit`
     - ✅ **Set username and password:** pick a username (e.g. `pi`) and a password you'll remember. Write them down.
     - ✅ **Configure wireless LAN:** your home WiFi name and password. Set the **country** to where you live.
     - ✅ **Set locale settings:** your time zone.
   - **Services** tab:
     - ✅ **Enable SSH** → **Use password authentication**.
7. Click **Save**, then **Yes**, then **Yes** again. Wait for it to write and verify (5–15 minutes).
8. Take the card out, put it in the Pi, and plug the Pi in. Give it **5 minutes** on its first start; it sets itself up and may restart once.

---

## 3. Connect to the Pi from your computer

You'll type a few commands into the Pi from your computer, using **SSH** (a text connection over your WiFi).

**On Windows 10/11:** press the Windows key, type `PowerShell`, and open **Windows PowerShell**.
**On a Mac:** open **Terminal** (in Applications → Utilities).

Type this and press Enter (change `pi` if you chose a different username):

```
ssh pi@zwifit.local
```

- The first time, it asks *"Are you sure you want to continue connecting?"* Type `yes` and press Enter.
- Type your Pi password and press Enter. **Nothing appears while you type the password**; that's normal.

You're in when you see something like `pi@zwifit:~ $`.

> **"Could not resolve hostname"?** Wait a couple more minutes and try again. If it still fails, find the Pi's IP address in your router's list of connected devices (it'll be called `zwifit`) and use that instead, e.g. `ssh pi@192.168.1.50`.

---

## 4. Install Zwifit

Copy this whole line, paste it into the SSH window (right-click pastes in PowerShell; Cmd+V on a Mac), and press Enter:

```
curl -fsSL https://raw.githubusercontent.com/Tinpushers/zwifit/main/scripts/install-pi.sh | bash
```

It will ask for your Pi password once, then get on with it. **It takes 10–20 minutes**, mostly installing software. Lots of text will scroll past; that's fine.

When it's done you'll see **"All done!"** and the address of the Zwifit page. Zwifit is now running and will start by itself every time the Pi is switched on.

You can close the SSH window: type `exit` and press Enter.

---

## 5. Find your machine's IP address (WiFi machines)

Zwifit needs to know where your machine is on your network.

- **On the machine:** many iFit consoles show it under **Settings → WiFi** or **Maintenance** (tap the iFit logo, or hold a corner of the screen, depending on model).
- **Or in your router:** log in to your router's admin page and look at the connected devices list for something like *iFit*, *NordicTrack*, *ProForm* or an Android device.

**Tip:** in your router, *reserve* this IP address for your machine (often called "DHCP reservation" or "static lease"). Otherwise it can change and Zwifit won't find the machine.

You can also leave the IP blank in Zwifit and it will try to find the machine by itself, which is slower and doesn't always work.

> **Bluetooth iFit machine?** (It pairs with the iFit app using a 4-character code on the console.) Follow [Bluetooth iFit machines](../README.md#bluetooth-ifit-machines) in the README instead of this step.

---

## 6. Set up Zwifit

On your phone, tablet or computer (on the same WiFi), open a web browser and go to:

**<http://zwifit.local:1337>**

*(On some Android phones `.local` addresses don't work. Use the Pi's IP address instead, e.g. `http://192.168.1.50:1337`.)*

Tap the **⚙ Settings** button at the top right and work down the page:

1. **Machine:** choose **Treadmill** or **Cross trainer** (for ellipticals and steppers), and miles or kilometres.
2. **iFit:** type in your machine's IP address.
3. **Bluetooth:** leave **FTMS** on. Turn on **RSC** only if an app can't see Zwifit otherwise.
4. **ANT+:** if you have a stick, choose what to broadcast as: **Footpod** for treadmills, a **Bike** option for cross trainers.
5. **App control:** choose whether apps may change the incline (and speed or resistance), and set your machine's lowest and highest incline. If your machine can go downhill, set **Min incline** to a negative number, like `-3`.

Settings save as soon as you change them. If a yellow **Restart** banner appears, tap **Restart** and wait about 10 seconds.

Back on the dashboard, the **iFit** chip at the top should turn green, and the numbers should move when you use the machine. 🎉

---

## 7. Connect your app

Switch the Pi and the machine on, wait a minute, then:

- **Zwift:** start a run. On the **Paired Devices** screen, tap **Run Speed** and choose **Zwifit Treadmill**. Do the same for **Cadence** if offered.
- **Kinomap:** go to **Equipment** → add a **Treadmill** (or **Elliptical/Cross trainer**) → choose a **Bluetooth** connection → pick **Zwifit Treadmill** / **Zwifit Cross Trainer**. Kinomap will now move the incline as the video goes up and down hills.
- **Garmin watch / other ANT+ devices:** pair a new **Footpod** (treadmill) or **Speed/Cadence sensor** (cross trainer).

> If your app shows *two* devices for your machine (Zwifit and the machine's own Bluetooth), pick the Zwifit one.

---

## 8. Everyday use

1. Switch on the machine, then plug in the Pi (or leave the Pi on).
2. Open your app and work out. That's it.

**Switching off safely:** pulling the plug on a Pi can occasionally damage its SD card. To avoid that, turn on **Settings → iFit → Exit when iFit disconnects**. Then, when you switch your machine off, the Pi shuts itself down; wait 20 seconds before unplugging it.

---

## Optional: a screen on the Pi

If you installed the normal (desktop) Raspberry Pi OS and have a screen attached, you can show the Zwifit dashboard full screen when the Pi starts. SSH in and run:

```
mkdir -p ~/.config/autostart
cat > ~/.config/autostart/zwifit-kiosk.desktop <<'EOF'
[Desktop Entry]
Type=Application
Name=Zwifit dashboard
Exec=sh -c "sleep 15; chromium-browser --kiosk --noerrdialogs --disable-infobars http://localhost:1337"
EOF
```

Restart the Pi with `sudo reboot`. (Press Alt+F4 to close the full-screen browser.)

---

## Updating Zwifit

SSH in (step 3) and run the install line from step 4 again. It updates Zwifit and keeps your settings.

## Something not working?

- **The Zwifit page won't open:** check the Pi is on and on WiFi (`ssh pi@zwifit.local` works?). Try the IP address instead of `zwifit.local`.
- **iFit chip stays grey/red:** check the IP address in Settings, that the machine is switched on and on WiFi, and that your phone app isn't also connected to it. See [Which machines work?](../README.md#which-machines-work); newer touchscreen consoles may not be supported.
- **The app can't find Zwifit:** check the **Apps** chip on the dashboard. If it says *unavailable*, run the install line again and look for warnings near the end.
- **The incline doesn't move when Kinomap/Zwift asks:** turn on **Settings → Troubleshooting → Debug log**. A live panel on the dashboard shows each request from the app and what Zwifit did with it. Check **App control** is on and the min/max incline suit your machine.
- **See what Zwifit is doing:** SSH in and run `journalctl -u zwifit -f` (Ctrl+C to stop).
- **Still stuck?** [Open an issue](https://github.com/Tinpushers/zwifit/issues/new) with your machine's brand, model and year, and attach the debug log (Debug log page → **Download**).

## Removing Zwifit

SSH in and run:

```
bash ~/zwifit/scripts/uninstall-pi.sh
```
