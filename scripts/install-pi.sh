#!/usr/bin/env bash
#
# Zwifit installer for Raspberry Pi OS (Bookworm or newer).
#
# Run this on the Pi, as your normal user (not with sudo):
#
#   curl -fsSL https://raw.githubusercontent.com/Tinpushers/zwifit/main/scripts/install-pi.sh | bash
#
# It is safe to run again: it updates Zwifit and leaves your settings alone.
#
set -euo pipefail

REPO_URL="${ZWIFIT_REPO:-https://github.com/Tinpushers/zwifit.git}"
BRANCH="${ZWIFIT_BRANCH:-main}"
INSTALL_DIR="${ZWIFIT_DIR:-$HOME/zwifit}"
NODE_MAJOR=22
RUN_AS="$(id -un)"

say()  { printf '\n\033[1;34m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31mXX\033[0m %s\n' "$*"; exit 1; }

if [ "$(id -u)" -eq 0 ]; then
	fail "Please run this as your normal user, not with sudo. It will ask for your password when it needs to."
fi
if [ "$(uname -m)" = "armv6l" ]; then
	fail "This Pi (Pi Zero W / Pi 1) is too old for Node.js $NODE_MAJOR. Please use a Pi Zero 2 W, 3, 4 or 5."
fi

say "Installing system packages (Bluetooth, USB and build tools)"
sudo apt-get update
sudo apt-get install -y git curl ca-certificates build-essential python3 \
	bluetooth bluez libbluetooth-dev libudev-dev libusb-1.0-0-dev rfkill net-tools

current_node_major() {
	command -v node >/dev/null 2>&1 && node -p 'process.versions.node.split(".")[0]' || echo 0
}
if [ "$(current_node_major)" -lt "$NODE_MAJOR" ]; then
	say "Installing Node.js $NODE_MAJOR"
	curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | sudo -E bash -
	sudo apt-get install -y nodejs
fi
echo "Node.js $(node -v), npm $(npm -v)"

say "Downloading Zwifit to $INSTALL_DIR"
if [ -d "$INSTALL_DIR/.git" ]; then
	git -C "$INSTALL_DIR" fetch --quiet origin "$BRANCH"
	git -C "$INSTALL_DIR" checkout --quiet "$BRANCH"
	git -C "$INSTALL_DIR" pull --ff-only --quiet origin "$BRANCH"
else
	git clone --branch "$BRANCH" "$REPO_URL" "$INSTALL_DIR"
fi
cd "$INSTALL_DIR"

say "Installing Zwifit's packages (this can take 5-10 minutes on a Pi, please be patient)"
if [ -f package-lock.json ]; then
	npm ci --omit=dev --no-audit --no-fund
else
	npm install --omit=dev --no-audit --no-fund
fi
# Loading bleno starts Bluetooth and keeps node running, so exit straight after.
if ! timeout 60 node -e "require('@abandonware/bleno'); process.exit(0)" >/dev/null 2>&1; then
	warn "The Bluetooth library did not build. Zwifit will run, but apps will not see it over Bluetooth."
	warn "Check the messages above, then run this installer again."
fi

say "Setting up Bluetooth"
# Zwifit drives the Bluetooth chip itself, so the system Bluetooth service must let go of it.
sudo systemctl disable --now bluetooth >/dev/null 2>&1 || true
sudo rfkill unblock bluetooth || true
sudo hciconfig hci0 up 2>/dev/null || true
# Let Node.js use Bluetooth without sudo (for running "npm start" by hand).
sudo setcap cap_net_raw,cap_net_admin+eip "$(readlink -f "$(command -v node)")"

say "Allowing ANT+ USB sticks"
sudo tee /etc/udev/rules.d/51-zwifit-ant.rules >/dev/null <<'EOF'
# Garmin ANT+ USB2 (1008) and USB-m (1009) sticks, used by Zwifit.
SUBSYSTEM=="usb", ATTRS{idVendor}=="0fcf", ATTRS{idProduct}=="1008", MODE="0666"
SUBSYSTEM=="usb", ATTRS{idVendor}=="0fcf", ATTRS{idProduct}=="1009", MODE="0666"
EOF
sudo udevadm control --reload-rules
sudo udevadm trigger --subsystem-match=usb || true

say "Starting Zwifit automatically when the Pi boots"
sudo tee /etc/systemd/system/zwifit.service >/dev/null <<EOF
[Unit]
Description=Zwifit: iFit to Zwift/Kinomap bridge
After=network-online.target
Wants=network-online.target

[Service]
User=$RUN_AS
WorkingDirectory=$INSTALL_DIR
ExecStartPre=+/usr/sbin/rfkill unblock bluetooth
ExecStartPre=+/bin/sh -c 'hciconfig hci0 up 2>/dev/null || true'
ExecStart=$(command -v node) app.js
Restart=always
RestartSec=3
# Exit code 99 means "the machine was switched off" (see shutdownOnDisconnect): power the Pi off.
RestartPreventExitStatus=99
ExecStopPost=+/bin/sh -c 'if [ "\$EXIT_STATUS" = "99" ]; then /usr/bin/systemctl poweroff; fi'
AmbientCapabilities=CAP_NET_RAW CAP_NET_ADMIN
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable zwifit >/dev/null
sudo systemctl restart zwifit

HOST="$(hostname)"
IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
say "All done!"
cat <<EOF

  Zwifit is running and will start by itself whenever the Pi is switched on.

  Open the Zwifit page on your phone, tablet or computer:

      http://$HOST.local:1337        (or http://$IP:1337)

  Then go to Settings to choose your machine type, enter your machine's
  IP address, and pick an ANT+ profile if you have an ANT+ stick.

  Useful commands:
      sudo systemctl status zwifit      is it running?
      journalctl -u zwifit -f           watch its log (Ctrl+C to stop)
      sudo systemctl restart zwifit     restart it

EOF
