#!/usr/bin/env bash
# Runs as root when the panel deletes a game server (zentrix-wipe.path). Ends everything that still runs as
# that server's user and empties its folder, so nothing is left for the next server that gets the user.
set -uo pipefail
shopt -s nullglob dotglob
for mark in /var/lib/zentrixhosting/wipe/*; do
  n="$(basename -- "$mark")"
  if [[ "$n" =~ ^[1-9][0-9]?$ ]] && id "zxgame$n" >/dev/null 2>&1; then
    systemctl kill --signal=KILL "zentrix-game@$n.service" 2>/dev/null
    systemctl stop "zentrix-game@$n.service"
    pkill -KILL -u "zxgame$n"
    find "/var/lib/zentrixhosting-games/$n" -xdev -mindepth 1 -delete
    systemctl reset-failed "zentrix-game@$n.service" 2>/dev/null
  fi
  rm -rf -- "$mark"
done
