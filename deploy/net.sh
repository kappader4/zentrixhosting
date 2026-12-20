#!/usr/bin/env bash
# Firewall for the game servers: their Linux users may open connections to the internet, but not to the home
# network or to other programs on this machine. Players can still join from anywhere, because answering a
# connection is not opening one. Run as root by zentrix-net.service.
set -euo pipefail
uids="$(getent passwd | awk -F: '$1 ~ /^zxgame[0-9]+$/ { printf "%s%s", s, $3; s = ", " }')"
[ -n "$uids" ] || { echo "No game users found" >&2; exit 1; }
nft -f - <<RULES
table inet zentrix
delete table inet zentrix
table inet zentrix {
	chain out {
		type filter hook output priority filter; policy accept;
		meta skuid != { $uids } accept
		ct state established,related accept
		meta nfproto ipv4 meta l4proto { tcp, udp } th dport 53 accept comment "looking up names"
		ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/3 } reject
		meta nfproto ipv6 reject comment "home devices have public IPv6 addresses, so they cannot be told apart"
	}
}
RULES
