#!/usr/bin/env bash
# Firewall for the game servers and the panel: neither may open connections to the home network, so a break-in
# there does not reach your other computers. Players and visitors still get in, because answering a connection
# is not opening one. Run as root by zentrix-net.service.
set -euo pipefail
uids="$(getent passwd | awk -F: '$1 ~ /^zxgame[0-9]+$/ { printf "%s%s", s, $3; s = ", " }')"
[ -n "$uids" ] || { echo "No game users found" >&2; exit 1; }
home="0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/3"
nft -f - <<RULES
table inet zentrix
delete table inet zentrix
table inet zentrix {
	chain games {
		ct state established,related accept
		ct state new limit rate over 50/second burst 1000 packets drop comment "no floods"
		meta nfproto ipv4 meta l4proto { tcp, udp } th dport 53 accept comment "looking up names"
		ip daddr { $home } reject
		meta nfproto ipv6 reject comment "home devices have public IPv6 addresses, so they cannot be told apart"
		meta l4proto != tcp reject comment "UDP is what attacks on others use"
		tcp dport { 25, 465, 587, 2525 } reject comment "no spam"
		accept
	}
	chain panel {
		ct state established,related accept
		oifname "lo" accept
		meta nfproto ipv4 meta l4proto { tcp, udp } th dport 53 accept
		ip daddr { $home } reject
		meta nfproto ipv6 reject
	}
	chain out {
		type filter hook output priority filter; policy accept;
		meta skuid { $uids } jump games
		meta skuid $(id -u zentrix) jump panel
	}
}
RULES
