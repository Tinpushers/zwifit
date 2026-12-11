#!/usr/bin/env bash
#
# Removes the Zwifit service and USB rule, and turns the system Bluetooth
# service back on. Leaves the zwifit folder (and your settings) in place;
# delete it yourself if you want it gone.
#
set -euo pipefail

sudo systemctl disable --now zwifit 2>/dev/null || true
sudo rm -f /etc/systemd/system/zwifit.service /etc/udev/rules.d/51-zwifit-ant.rules
sudo systemctl daemon-reload
sudo udevadm control --reload-rules || true
sudo systemctl enable --now bluetooth || true

echo "Zwifit has been removed from startup. Your zwifit folder is still there."
