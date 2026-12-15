#!/usr/bin/env bash
set -euo pipefail

src="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
node_bin="$(command -v node || true)"
if [[ "${EUID}" != 0 ]]; then
  echo 'Eseguire lo script con sudo.' >&2
  exit 1
fi
if [[ -z "$node_bin" || "$node_bin" != /usr/* ]]; then
  echo 'Installare Node.js 24 LTS in /usr/local/bin o /usr/bin.' >&2
  exit 1
fi
"$node_bin" -e 'const [major,minor]=process.versions.node.split(".").map(Number); if(major!==24 || minor<14) process.exit(1); require("node:sqlite")'
if ! getent group smart-dmx > /dev/null; then
  groupadd --system smart-dmx
fi
if ! id smart-dmx > /dev/null 2>&1; then
  useradd --system --gid smart-dmx --home-dir /var/lib/smart-dmx --shell /usr/sbin/nologin smart-dmx
fi
systemctl stop smart-dmx 2>/dev/null || true
install -d -m 755 /opt/smart-dmx
cp -R "$src/server" "$src/public" /opt/smart-dmx/
install -m 644 "$src/package.json" /opt/smart-dmx/package.json
install -m 755 "$src/deploy/maintenance-update.sh" /usr/local/sbin/smart-dmx-aggiorna
install -D -m 644 "$src/deploy/djlink-capture.py" /opt/smart-dmx/deploy/djlink-capture.py
install -m 755 "$src/deploy/djlink-announce.py" /usr/local/sbin/smart-dmx-annuncia-djlink
install -m 755 "$src/deploy/midi-xz.py" /usr/local/bin/smart-dmx-midi-xz
install -D -m 644 "$src/deploy/ota-install.mjs" /opt/smart-dmx/deploy/ota-install.mjs
install -m 644 "$src/deploy/smart-dmx-ota.path" /etc/systemd/system/
sed "s|@NODE@|$node_bin|g" "$src/deploy/smart-dmx-ota.service" > /etc/systemd/system/smart-dmx-ota.service
install -m 644 "$src/deploy/smart-dmx-djlink.socket" "$src/deploy/smart-dmx-djlink@.service" /etc/systemd/system/
install -m 755 "$src/deploy/djlink-prepare.sh" /usr/local/sbin/smart-dmx-prepara-djlink
sed "s|@NODE@|$node_bin|g" "$src/deploy/smart-dmx.service" > /etc/systemd/system/smart-dmx.service
systemctl daemon-reload
if [[ -x /usr/bin/python3 ]]; then
  systemctl enable --now smart-dmx-djlink.socket || echo 'Socket Pro DJ Link non disponibile. Vedi la guida XDJ-XZ.' >&2
else
  echo 'Per Pro DJ Link serve /usr/bin/python3. Vedi la guida XDJ-XZ.' >&2
fi
systemctl enable --now smart-dmx
systemctl enable --now smart-dmx-ota.path
