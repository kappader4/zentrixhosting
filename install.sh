#!/usr/bin/env bash
# ZentrixHosting installer and updater for Ubuntu 22.04 / 24.04 (and Debian 12).
#   curl -fsSL https://raw.githubusercontent.com/kappader4/zentrixhosting/main/install.sh | sudo bash
# Options (pass after "bash -s --"):
#   --port 8080            port for the panel (default 8080)
#   --domain example.net   serve the panel on https://example.net with a free certificate (installs Caddy)
#   --backups /mnt/hdd     keep backups on another drive, mounted there (moves the ones you have)
set -euo pipefail

REPO="${ZENTRIX_REPO:-https://github.com/kappader4/zentrixhosting.git}"
BRANCH="${ZENTRIX_BRANCH:-main}"
APP=/opt/zentrixhosting
DATA=/var/lib/zentrixhosting
CONF=/etc/zentrixhosting.env
SVC=zentrixhosting
RUNAS=zentrix
GAMES=/var/lib/zentrixhosting-games
SLOTS=20

OR='\033[38;5;208m'; DIM='\033[2m'; OFF='\033[0m'
say()  { echo -e "${OR}==>${OFF} $*"; }
die()  { echo -e "\033[31mError:${OFF} $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this with sudo."
[ -r /etc/os-release ] && . /etc/os-release
case "${ID:-}" in ubuntu|debian) ;; *) echo "Warning: only Ubuntu and Debian are tested." ;; esac
command -v systemctl >/dev/null || die "systemd is required."

# Keep earlier choices when updating.
PORT=8080; DOMAIN=""; BACKUPS=""
[ -f "$CONF" ] && . "$CONF"
ZENTRIX_BACKUPS_OLD="${ZENTRIX_BACKUPS:-}"
PORT="${ZENTRIX_PORT:-$PORT}"; DOMAIN="${ZENTRIX_DOMAIN:-$DOMAIN}"
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="$2"; shift 2 ;;
    --domain) DOMAIN="$2"; shift 2 ;;
    --backups) BACKUPS="${2%/}"; shift 2 ;;
    *) die "Unknown option: $1" ;;
  esac
done
[[ "$PORT" =~ ^[0-9]+$ ]] || die "Port must be a number."

UPDATING=0; [ -d "$APP/.git" ] && UPDATING=1

say "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
BSTORE="$DATA/backups"
if [ -n "$BACKUPS" ]; then
  [[ "$BACKUPS" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "Give the full path of the folder where the drive is mounted, like /mnt/hdd."
  case "$BACKUPS/" in /home/*|/root/*|/run/*|/tmp/*|/var/lib/zentrix*) die "Mount the drive under /mnt or /srv, not in $BACKUPS." ;; esac
  mountpoint -q "$BACKUPS" || die "No drive is mounted at $BACKUPS. Mount it there first, or check that it is connected."
  BSTORE="$BACKUPS/zentrixhosting-backups"
fi

apt-get update -qq
apt-get install -y -qq curl ca-certificates git tar gnupg nftables unattended-upgrades >/dev/null
# Ubuntu installs security updates by itself. Make sure that is on, but leave an existing choice alone.
[ -f /etc/apt/apt.conf.d/20auto-upgrades ] || printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades

NODE_MAJOR=0
command -v node >/dev/null && NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  say "Installing Node.js 24"
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
NODE_BIN="$(command -v node)"

if ! id "$RUNAS" >/dev/null 2>&1; then
  say "Creating the '$RUNAS' system user"
  useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin "$RUNAS"
fi
mkdir -p "$DATA"
chown "$RUNAS:$RUNAS" "$DATA"
chmod 711 "$DATA"

say "Preparing a separate user for each game server"
mkdir -p "$GAMES"
chown root:root "$GAMES"
chmod 711 "$GAMES"
for n in $(seq 1 "$SLOTS"); do
  id "zxgame$n" >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir "$GAMES/$n" --shell /usr/sbin/nologin "zxgame$n"
  install -d -o "zxgame$n" -g "zxgame$n" -m 700 "$GAMES/$n"
done

if [ "$UPDATING" -eq 1 ]; then
  say "Updating ZentrixHosting"
  git -C "$APP" fetch -q --depth 1 origin "$BRANCH"
  git -C "$APP" reset -q --hard FETCH_HEAD
else
  say "Downloading ZentrixHosting"
  rm -rf "$APP"
  git clone -q --depth 1 --branch "$BRANCH" "$REPO" "$APP"
fi
cd "$APP"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error
chown -R root:root "$APP"

# With a domain only the HTTPS proxy can reach the panel, over a private socket. Game servers can open any port.
SOCK=""; [ -n "$DOMAIN" ] && SOCK=/run/zentrixhosting/panel.sock
cat > "$CONF" <<EOF
PORT=$PORT
DOMAIN=$DOMAIN
BACKUPS=$BACKUPS
ZENTRIX_BACKUPS=${BACKUPS:+$BSTORE}
ZENTRIX_PORT=$PORT
ZENTRIX_HOST=0.0.0.0
ZENTRIX_SOCKET=$SOCK
ZENTRIX_GAME_SOCKETS=/run/zentrix-games
ZENTRIX_GAME_SLOTS=$SLOTS
ZENTRIX_DATA=$DATA
NODE_ENV=production
EOF
chmod 644 "$CONF"

say "Stopping the panel and its game servers for the update"
systemctl stop "$SVC" 2>/dev/null || true
systemctl stop 'zentrix-game@*.service' 2>/dev/null || true
install -d -o "$RUNAS" -g "$RUNAS" -m 755 "$DATA/java"
install -d -o "$RUNAS" -g "$RUNAS" -m 700 "$DATA/wipe"
"$NODE_BIN" "$APP/deploy/migrate.mjs" "$DATA" "$GAMES" "$SLOTS"
install -d -o "$RUNAS" -g "$RUNAS" -m 700 "$BSTORE"
BOLD="${ZENTRIX_BACKUPS_OLD:-$DATA/backups}"
if [ "$BOLD" != "$BSTORE" ] && [ -n "$(ls -A "$BOLD" 2>/dev/null)" ]; then
  say "Moving your backups to $BSTORE"
  # The old ones go away only once every byte has been copied.
  cp -a "$BOLD/." "$BSTORE/" && diff -rq "$BOLD" "$BSTORE" >/dev/null || die "Copying the backups failed. The old ones are still in $BOLD."
  find "$BOLD" -mindepth 1 -delete
fi

say "Setting up the system services"
cat > "/etc/systemd/system/$SVC.service" <<EOF
[Unit]
Description=ZentrixHosting game server panel
After=network-online.target${BACKUPS:+ $(systemd-escape -p --suffix=mount "$BACKUPS")}
Wants=network-online.target

[Service]
Type=simple
User=$RUNAS
Group=$RUNAS
EnvironmentFile=$CONF
WorkingDirectory=$DATA
ExecStart=$NODE_BIN $APP/src/index.js
Restart=on-failure
RestartSec=5
TimeoutStopSec=150
LimitNOFILE=65536
RuntimeDirectory=zentrixhosting
RuntimeDirectoryMode=0750
NoNewPrivileges=true
CapabilityBoundingSet=
ProtectSystem=strict
ReadWritePaths=$DATA${BACKUPS:+ -$BSTORE}
ProtectHome=true
ProtectProc=invisible
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectKernelLogs=true
ProtectControlGroups=true
ProtectClock=true
RestrictSUIDSGID=true
RestrictNamespaces=true
RestrictRealtime=true
LockPersonality=true

[Install]
WantedBy=multi-user.target
EOF

# One of these per game server. It runs the server and everything that touches its files.
cat > /etc/systemd/system/zentrix-game@.socket <<EOF
[Unit]
Description=Link between the panel and game server %i

[Socket]
ListenStream=/run/zentrix-games/%i.sock
SocketUser=$RUNAS
SocketMode=0600

[Install]
WantedBy=sockets.target
EOF
cat > /etc/systemd/system/zentrix-game@.service <<EOF
[Unit]
Description=ZentrixHosting game server %i
After=network-online.target zentrix-net.service
Requires=zentrix-net.service
PartOf=$SVC.service

[Service]
Type=simple
User=zxgame%i
Group=zxgame%i
Environment=NODE_ENV=production ZENTRIX_AGENT=1 ZENTRIX_DATA=$GAMES/%i HOME=$GAMES/%i
WorkingDirectory=$GAMES/%i
ExecStart=$NODE_BIN $APP/src/agent.js
# Give Minecraft time to save. Whatever else the server started is ended with it.
KillMode=mixed
TimeoutStopSec=150
LimitNOFILE=65536
UMask=0077
Slice=zentrixgames.slice
# If memory runs out, end a game server rather than the panel.
OOMScoreAdjust=500
TasksMax=4096
# It sees its own folder and Java, and none of the panel, the backups or the other servers.
TemporaryFileSystem=/var/lib:ro /run:ro
BindPaths=$GAMES/%i
BindReadOnlyPaths=$DATA/java -/run/systemd/resolve
ReadWritePaths=$GAMES/%i
NoNewPrivileges=true
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=true
ProtectProc=invisible
PrivateTmp=true
PrivateDevices=true
PrivateIPC=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectKernelLogs=true
ProtectControlGroups=true
ProtectClock=true
ProtectHostname=true
RestrictSUIDSGID=true
RestrictNamespaces=true
RestrictRealtime=true
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK
LockPersonality=true
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM
EOF
# All game servers together: the panel and Ubuntu keep 1 GB of memory and go first when the CPU or drive is busy.
MEM=$(( $(awk '/^MemTotal/ { print $2 }' /proc/meminfo) / 1024 - 1024 )); [ "$MEM" -gt 1024 ] || MEM=1024
cat > /etc/systemd/system/zentrixgames.slice <<EOF
[Unit]
Description=All ZentrixHosting game servers

[Slice]
MemoryMax=${MEM}M
CPUWeight=40
IOWeight=40
EOF
cat > /etc/systemd/system/zentrix-guard.service <<EOF
[Unit]
Description=Stop a game server that fills the drive

[Service]
Type=oneshot
ExecStart=/bin/bash $APP/deploy/guard.sh
EOF
cat > /etc/systemd/system/zentrix-guard.timer <<EOF
[Unit]
Description=Watch the space left for ZentrixHosting

[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
EOF
cat > /etc/systemd/system/zentrix-net.service <<EOF
[Unit]
Description=Keep ZentrixHosting and its game servers out of the home network
After=nftables.service ufw.service

[Service]
Type=oneshot
RemainAfterExit=true
ExecStart=/bin/bash $APP/deploy/net.sh

[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/zentrix-wipe.path <<EOF
[Unit]
Description=Notice when a ZentrixHosting game server was deleted

[Path]
DirectoryNotEmpty=$DATA/wipe

[Install]
WantedBy=paths.target
EOF
cat > /etc/systemd/system/zentrix-wipe.service <<EOF
[Unit]
Description=Clean up after a deleted ZentrixHosting game server

[Service]
Type=oneshot
ExecStart=/bin/bash $APP/deploy/wipe.sh
EOF
systemctl daemon-reload
systemctl enable -q zentrix-net.service
systemctl restart zentrix-net.service
systemctl enable -q --now zentrix-wipe.path zentrix-guard.timer
for n in $(seq 1 "$SLOTS"); do echo "zentrix-game@$n.socket"; done | xargs systemctl enable -q --now
systemctl enable -q "$SVC"
systemctl restart "$SVC"

if [ -n "$DOMAIN" ]; then
  if ! command -v caddy >/dev/null; then
    say "Installing Caddy for HTTPS"
    apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https >/dev/null
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq && apt-get install -y -qq caddy >/dev/null
  fi
  usermod -aG "$RUNAS" caddy
  # Caddy's control port has no password, and a malicious mod could use it to take over the website. So it is off.
  cat > /etc/caddy/Caddyfile <<EOF
{
	admin off
	servers {
		max_header_size 16KB
		timeouts {
			read_header 10s
			idle 2m
		}
	}
}
$DOMAIN {
	reverse_proxy unix/$SOCK
}
EOF
  systemctl restart caddy
fi

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  say "Opening firewall ports"
  if [ -n "$DOMAIN" ]; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; else ufw allow "$PORT/tcp" >/dev/null; fi
  ufw allow 25565:25600/tcp >/dev/null
fi

for _ in $(seq 1 20); do if [ -n "$SOCK" ]; then [ -S "$SOCK" ] && break; else curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/state" && break; fi; sleep 0.5; done
systemctl is-active -q "$SVC" || die "The panel did not start. See: journalctl -u $SVC -n 50"

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
URL="http://${IP:-your-server-ip}:$PORT"; [ -n "$DOMAIN" ] && URL="https://$DOMAIN"
echo
CODE="$(cat "$DATA/setup-code" 2>/dev/null || true)"
if [ "$UPDATING" -eq 1 ]; then
  say "ZentrixHosting is updated and running at ${OR}$URL${OFF}"
else
  say "ZentrixHosting is installed and running at ${OR}$URL${OFF}"
fi
if [ -n "$CODE" ]; then
  echo -e "    Open it and create your owner account with this setup code: ${OR}$CODE${OFF}"
fi
echo -e "${DIM}    Logs:   journalctl -u $SVC -f"
echo -e "    Data:   $DATA${BACKUPS:+ (backups: $BSTORE)}"
echo -e "    Update: run this installer again${OFF}"
