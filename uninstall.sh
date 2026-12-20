#!/usr/bin/env bash
# Removes the ZentrixHosting panel. Your servers, worlds and backups stay unless you pass --purge.
#   sudo bash /opt/zentrixhosting/uninstall.sh [--purge]
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run this with sudo."; exit 1; }

systemctl disable --now zentrixhosting zentrix-wipe.path 2>/dev/null || true
systemctl stop 'zentrix-game@*.service' 2>/dev/null || true
for n in $(seq 1 20); do systemctl disable --now "zentrix-game@$n.socket" 2>/dev/null || true; done
systemctl disable --now zentrix-net.service zentrix-guard.timer 2>/dev/null || true
nft delete table inet zentrix 2>/dev/null || true
rm -f /etc/systemd/system/zentrixgames.slice /etc/systemd/system/zentrix-guard.* /etc/systemd/system/zentrix-net.service /etc/systemd/system/zentrix-game@.* /etc/systemd/system/zentrix-wipe.* /etc/systemd/system/zentrixhosting.service /etc/zentrixhosting.env
systemctl daemon-reload
rm -rf /opt/zentrixhosting

if [ "${1:-}" = "--purge" ]; then
  rm -rf /var/lib/zentrixhosting /var/lib/zentrixhosting-games
  for n in $(seq 1 20); do userdel "zxgame$n" 2>/dev/null || true; done
  userdel zentrix 2>/dev/null || true
  echo "ZentrixHosting and all server data were removed."
else
  echo "ZentrixHosting was removed. Your servers are still in /var/lib/zentrixhosting-games and your backups in /var/lib/zentrixhosting."
fi
