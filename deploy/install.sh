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
# La nuova versione viene preparata a parte e sostituita con una rinomina: niente file vecchi mescolati
# ai nuovi e, in caso di errore, si torna alla versione precedente e si riavvia il servizio.
app=/opt/smart-dmx
stage="$app.new"
previous="$app.previous"
swapped=no
rollback() {
  local status=$?
  if [[ "$status" != 0 ]]; then
    echo 'Installazione non riuscita: ripristino della versione precedente.' >&2
    if [[ "$swapped" == yes && -d "$previous" ]]; then
      rm -rf -- "$app"
      mv -- "$previous" "$app"
    fi
    rm -rf -- "$stage"
    systemctl daemon-reload 2>/dev/null || true
    systemctl start smart-dmx 2>/dev/null || true
  fi
  exit "$status"
}
trap rollback EXIT
# Anche un timeout del servizio di aggiornamento (SIGTERM) deve passare dal ripristino.
trap 'exit 143' TERM INT HUP
rm -rf -- "$stage"
install -d -m 755 "$stage" "$stage/deploy"
cp -R "$src/server" "$src/public" "$stage/"
install -m 644 "$src/package.json" "$stage/package.json"
install -m 644 "$src/deploy/djlink-capture.py" "$src/deploy/ota-install.mjs" "$stage/deploy/"
systemctl stop smart-dmx 2>/dev/null || true
rm -rf -- "$previous"
if [[ -d "$app" ]]; then mv -- "$app" "$previous"; fi
swapped=yes
mv -- "$stage" "$app"
install -m 755 "$src/deploy/maintenance-update.sh" /usr/local/sbin/smart-dmx-aggiorna
install -m 755 "$src/deploy/djlink-announce.py" /usr/local/sbin/smart-dmx-annuncia-djlink
install -m 755 "$src/deploy/midi-xz.py" /usr/local/bin/smart-dmx-midi-xz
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
