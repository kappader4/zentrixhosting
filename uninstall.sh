#!/usr/bin/env bash
# Removes the ZentrixHosting panel. Your servers, worlds and backups stay unless you pass --purge.
#   sudo bash /opt/zentrixhosting/uninstall.sh [--purge]
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run this with sudo."; exit 1; }

systemctl disable --now zentrixhosting 2>/dev/null || true
rm -f /etc/systemd/system/zentrixhosting.service /etc/zentrixhosting.env
systemctl daemon-reload
rm -rf /opt/zentrixhosting

if [ "${1:-}" = "--purge" ]; then
  rm -rf /var/lib/zentrixhosting
  userdel zentrix 2>/dev/null || true
  echo "ZentrixHosting and all server data were removed."
else
  echo "ZentrixHosting was removed. Your servers and backups are still in /var/lib/zentrixhosting."
fi
