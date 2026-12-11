#!/bin/bash
cd /home/pi/zwifit/
sudo -u pi npm start SHUTDOWN_ONDISCONNECT=1
code=$?
if [ "$code" = "99" ]; then
 /sbin/reboot
else
  echo "ReturnCode: $code"
fi
