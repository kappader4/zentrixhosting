#!/usr/bin/env bash
# Runs as root every minute (zentrix-guard.timer). When the drive is almost full, it stops the game server that
# wrote the most in the last 15 minutes, so one bad mod cannot take the panel and the other servers down.
set -uo pipefail
GAMES=/var/lib/zentrixhosting-games
free="$(df --output=avail -B1 "$GAMES" | tail -1)"
[ "$free" -lt $((5 * 1024 ** 3)) ] || exit 0
worst=""; most=-1
for dir in "$GAMES"/*/; do
  n="$(basename -- "$dir")"
  systemctl is-active -q "zentrix-game@$n.service" || continue
  wrote="$(find "$dir" -xdev -type f -mmin -15 -printf '%b\n' 2>/dev/null | awk '{ s += $1 } END { printf "%d", s }')"
  if [ "$wrote" -gt "$most" ]; then most="$wrote"; worst="$n"; fi
done
[ -n "$worst" ] || exit 0
echo "The drive is almost full. Stopping game server $worst."
systemctl stop "zentrix-game@$worst.service"
