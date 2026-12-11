#!/usr/bin/env bash
# One-time bootstrap for a fresh Ubuntu 24.04 VM. Run as root:
#
#   bash deploy/setup-vm.sh
#
# Installs Docker, opens only SSH/HTTP/HTTPS, adds swap, and schedules the
# daily incremental import and the nightly database backup.
set -Eeuo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "run as root" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
# A fresh VM is usually still running its own first-boot apt jobs; wait for the lock instead of failing.
apt-get() { command apt-get -o DPkg::Lock::Timeout=600 "$@"; }

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="docker compose -f $REPO_DIR/docker-compose.prod.yml --env-file $REPO_DIR/deploy/prod.env"

# ── Docker ───────────────────────────────────────────────────────────────────
if ! command -v docker >/dev/null; then
  apt-get update
  apt-get install -y ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

# Keep container logs from filling the disk.
if [ ! -f /etc/docker/daemon.json ]; then
  cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }
JSON
  systemctl restart docker
fi

# ── Firewall ─────────────────────────────────────────────────────────────────
apt-get install -y ufw unattended-upgrades
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

# ── Swap (builds and imports spike memory on a small VM) ─────────────────────
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

# ── Scheduled jobs ───────────────────────────────────────────────────────────
mkdir -p /var/backups/donguri /var/log/donguri
# Other sites served by the same Caddy keep their site files and static files here.
mkdir -p /opt/sites/conf /opt/sites/www

cat > /etc/cron.d/donguri <<CRON
# Nightly database backup at 06:00 UTC, keep 14 days.
0 6 * * * root $REPO_DIR/deploy/backup.sh >> /var/log/donguri/backup.log 2>&1
# Catalog: Wikidata changes every 8 hours; deletions and merges once a night. Both do nothing
# useful until the catalog has been filled once (deploy/README.md, "Catalog import").
15 1,9,17 * * * root $REPO_DIR/deploy/catalog.sh update >> /var/log/donguri/catalog.log 2>&1
45 4 * * * root $REPO_DIR/deploy/catalog.sh reconcile >> /var/log/donguri/catalog.log 2>&1
CRON
chmod 644 /etc/cron.d/donguri
chmod +x "$REPO_DIR/deploy/backup.sh" "$REPO_DIR/deploy/deploy.sh" "$REPO_DIR/deploy/catalog.sh"

echo
echo "Done. Next:"
echo "  cp $REPO_DIR/deploy/prod.env.example $REPO_DIR/deploy/prod.env   # then fill it in"
echo "  $REPO_DIR/deploy/deploy.sh --build"
