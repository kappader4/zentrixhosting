#!/usr/bin/env bash
# ZentrixHosting installer and updater for Ubuntu 22.04 / 24.04 (and Debian 12).
#   curl -fsSL https://raw.githubusercontent.com/kappader4/zentrixhosting/main/install.sh | sudo bash
# Options (pass after "bash -s --"):
#   --port 8080            port for the panel (default 8080)
#   --domain example.net   serve the panel on https://example.net with a free certificate (installs Caddy)
set -euo pipefail

REPO="${ZENTRIX_REPO:-https://github.com/kappader4/zentrixhosting.git}"
BRANCH="${ZENTRIX_BRANCH:-main}"
APP=/opt/zentrixhosting
DATA=/var/lib/zentrixhosting
CONF=/etc/zentrixhosting.env
SVC=zentrixhosting
RUNAS=zentrix

OR='\033[38;5;208m'; DIM='\033[2m'; OFF='\033[0m'
say()  { echo -e "${OR}==>${OFF} $*"; }
die()  { echo -e "\033[31mError:${OFF} $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this with sudo."
[ -r /etc/os-release ] && . /etc/os-release
case "${ID:-}" in ubuntu|debian) ;; *) echo "Warning: only Ubuntu and Debian are tested." ;; esac
command -v systemctl >/dev/null || die "systemd is required."

# Keep earlier choices when updating.
PORT=8080; DOMAIN=""
[ -f "$CONF" ] && . "$CONF"
PORT="${ZENTRIX_PORT:-$PORT}"; DOMAIN="${ZENTRIX_DOMAIN:-$DOMAIN}"
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="$2"; shift 2 ;;
    --domain) DOMAIN="$2"; shift 2 ;;
    *) die "Unknown option: $1" ;;
  esac
done
[[ "$PORT" =~ ^[0-9]+$ ]] || die "Port must be a number."

UPDATING=0; [ -d "$APP/.git" ] && UPDATING=1

say "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates git tar gnupg >/dev/null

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
chmod 750 "$DATA"

if [ "$UPDATING" -eq 1 ]; then
  say "Updating ZentrixHosting"
  git -C "$APP" fetch -q --depth 1 origin "$BRANCH"
  git -C "$APP" reset -q --hard "origin/$BRANCH"
else
  say "Downloading ZentrixHosting"
  rm -rf "$APP"
  git clone -q --depth 1 --branch "$BRANCH" "$REPO" "$APP"
fi
cd "$APP"
npm ci --omit=dev --no-audit --no-fund --loglevel=error
chown -R root:root "$APP"

HOST=0.0.0.0; [ -n "$DOMAIN" ] && HOST=127.0.0.1
cat > "$CONF" <<EOF
PORT=$PORT
DOMAIN=$DOMAIN
ZENTRIX_PORT=$PORT
ZENTRIX_HOST=$HOST
ZENTRIX_DATA=$DATA
NODE_ENV=production
EOF
chmod 644 "$CONF"

say "Setting up the system service"
cat > "/etc/systemd/system/$SVC.service" <<EOF
[Unit]
Description=ZentrixHosting game server panel
After=network-online.target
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
# Give Minecraft servers time to save and stop when the panel stops.
KillMode=mixed
TimeoutStopSec=150
LimitNOFILE=65536
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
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
  cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	reverse_proxy 127.0.0.1:$PORT
}
EOF
  systemctl reload caddy || systemctl restart caddy
fi

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  say "Opening firewall ports"
  if [ -n "$DOMAIN" ]; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; else ufw allow "$PORT/tcp" >/dev/null; fi
  ufw allow 25565:25600/tcp >/dev/null
fi

sleep 2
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
echo -e "    Data:   $DATA"
echo -e "    Update: run this installer again${OFF}"
