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
source "$src/deploy/service-health.sh"
exec 8>/run/lock/smart-dmx-install.lock
flock -n 8 || { echo 'Installazione già in corso.' >&2; exit 1; }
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
had_service=no
if systemctl cat smart-dmx.service >/dev/null 2>&1; then had_service=yes; fi
backup=''
db_saved=no
data=/var/lib/smart-dmx
old_env="$(systemctl show --property=Environment --value smart-dmx.service 2>/dev/null || true)"
if [[ "$old_env" =~ (^|[[:space:]])DMX_DATA=(/[^[:space:]]+) ]]; then data="${BASH_REMATCH[2]}"; fi
transaction="$(mktemp -d)"
files=(/usr/local/sbin/smart-dmx-wifi /usr/local/sbin/smart-dmx-aggiorna /usr/local/sbin/smart-dmx-annuncia-djlink
  /usr/local/bin/smart-dmx-midi-xz /usr/local/sbin/smart-dmx-prepara-djlink
  /etc/systemd/system/smart-dmx.service /etc/systemd/system/smart-dmx-ota.service
  /etc/systemd/system/smart-dmx-ota.path /etc/systemd/system/smart-dmx-djlink.socket
  /etc/systemd/system/smart-dmx-djlink@.service /etc/systemd/system/smart-dmx-djlink-prepare@.service
  /etc/systemd/system/smart-dmx-power@.path /etc/systemd/system/smart-dmx-power@.service
  /etc/systemd/system/smart-dmx-terminal.path /etc/systemd/system/smart-dmx-terminal.service
  /usr/local/bin/smart-dmx-kiosk /usr/local/lib/smart-dmx-kiosk/avvia /usr/local/lib/smart-dmx-kiosk/splash.html
  /etc/systemd/system/smart-dmx-kiosk.service /etc/systemd/system/smart-dmx-kiosk-hotplug.service
  /etc/udev/rules.d/99-smart-dmx-kiosk.rules /etc/pam.d/smart-dmx-kiosk
  /etc/chromium/policies/managed/smart-dmx-kiosk.json)
power_paths=(smart-dmx-power@poweroff.path smart-dmx-power@reboot.path)
db_files=(controller.sqlite controller.sqlite-wal controller.sqlite-shm)
rollback() {
  local status=$?
  if [[ "$status" != 0 ]]; then
    set +e
    echo 'Installazione non riuscita: ripristino della versione precedente.' >&2
    if [[ "$swapped" == yes ]]; then
      systemctl stop smart-dmx
      if [[ ! -e "$transaction/smart-dmx-power@.path" ]]; then systemctl disable --now "${power_paths[@]}"; fi
      if [[ ! -e "$transaction/smart-dmx-terminal.path" ]]; then systemctl disable --now smart-dmx-terminal.path; fi
      if [[ -d "$previous" ]]; then
        rm -rf -- "$app"
        mv -- "$previous" "$app"
      elif [[ "$had_service" == no ]]; then
        systemctl disable --now smart-dmx smart-dmx-djlink.socket smart-dmx-ota.path
        rm -rf -- "$app"
      fi
      for file in "${files[@]}"; do
        if [[ -e "$transaction/${file##*/}" || -L "$transaction/${file##*/}" ]]; then
          cp -a -- "$transaction/${file##*/}" "$file"
        else
          rm -f -- "$file"
        fi
      done
      if [[ "$db_saved" == yes ]]; then
        for file in "${db_files[@]}"; do
          rm -f -- "$data/$file"
          if [[ -f "$backup/$file" ]]; then cp -a -- "$backup/$file" "$data/$file"; fi
        done
      fi
    fi
    rm -rf -- "$stage"
    systemctl daemon-reload 2>/dev/null || true
    if [[ "$had_service" == yes ]]; then systemctl start smart-dmx; fi
  fi
  rm -rf -- "$transaction"
  exit "$status"
}
trap rollback EXIT
# Anche un timeout del servizio di aggiornamento (SIGTERM) deve passare dal ripristino.
trap 'exit 143' TERM INT HUP
rm -rf -- "$stage"
install -d -m 755 "$stage" "$stage/deploy"
cp -R "$src/server" "$src/public" "$stage/"
# L'archivio OTA viene estratto con umask 077. L'account del servizio deve poter leggere codice e asset.
chmod -R u=rwX,go=rX "$stage/server" "$stage/public"
install -m 644 "$src/package.json" "$stage/package.json"
install -m 644 "$src/deploy/djlink-capture.py" "$src/deploy/ota-install.mjs" "$stage/deploy/"
if ! runuser -u smart-dmx -- test -r "$stage/server/app.mjs" ||
   ! runuser -u smart-dmx -- test -r "$stage/public/index.html"; then
  echo 'L’utente smart-dmx non può leggere la nuova installazione.' >&2
  exit 1
fi
for file in "${files[@]}"; do
  if [[ -e "$file" || -L "$file" ]]; then cp -a -- "$file" "$transaction/${file##*/}"; fi
done
if [[ "$had_service" == yes ]]; then
  systemctl stop smart-dmx
  backup="$(mktemp -d "/var/backups/smart-dmx-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")"
  for file in "${db_files[@]}"; do
    if [[ -f "$data/$file" ]]; then cp -a -- "$data/$file" "$backup/$file"; fi
  done
  db_saved=yes
fi
rm -rf -- "$previous"
swapped=yes
if [[ -d "$app" ]]; then mv -- "$app" "$previous"; fi
mv -- "$stage" "$app"
install -m 755 "$src/deploy/dual-wifi.py" /usr/local/sbin/smart-dmx-wifi
install -m 755 "$src/deploy/maintenance-update.sh" /usr/local/sbin/smart-dmx-aggiorna
# La prova attiva Pro DJ Link è sospesa: rimuove il comando installato dalle versioni precedenti.
rm -f -- /usr/local/sbin/smart-dmx-annuncia-djlink
install -m 755 "$src/deploy/midi-xz.py" /usr/local/bin/smart-dmx-midi-xz
install -m 644 "$src/deploy/smart-dmx-ota.path" /etc/systemd/system/
install -m 644 "$src/deploy/smart-dmx-power@.path" "$src/deploy/smart-dmx-power@.service" /etc/systemd/system/
install -m 644 "$src/deploy/smart-dmx-terminal.path" "$src/deploy/smart-dmx-terminal.service" /etc/systemd/system/
sed "s|@NODE@|$node_bin|g" "$src/deploy/smart-dmx-ota.service" > /etc/systemd/system/smart-dmx-ota.service
install -m 644 "$src/deploy/smart-dmx-djlink.socket" "$src/deploy/smart-dmx-djlink@.service" \
  "$src/deploy/smart-dmx-djlink-prepare@.service" /etc/systemd/system/
install -m 755 "$src/deploy/djlink-prepare.sh" /usr/local/sbin/smart-dmx-prepara-djlink
sed "s|@NODE@|$node_bin|g" "$src/deploy/smart-dmx.service" > /etc/systemd/system/smart-dmx.service
# Schermo locale (kiosk): solo i file. Si attiva con "sudo smart-dmx-kiosk installa"; se era già attivo resta com'è.
install -m 755 "$src/deploy/kiosk.sh" /usr/local/bin/smart-dmx-kiosk
install -d -m 755 /usr/local/lib/smart-dmx-kiosk
install -m 755 "$src/deploy/kiosk-avvia.sh" /usr/local/lib/smart-dmx-kiosk/avvia
install -m 644 "$src/deploy/kiosk-splash.html" /usr/local/lib/smart-dmx-kiosk/splash.html
install -m 644 "$src/deploy/smart-dmx-kiosk.service" "$src/deploy/smart-dmx-kiosk-hotplug.service" /etc/systemd/system/
install -d -m 755 /etc/udev/rules.d /etc/pam.d
install -m 644 "$src/deploy/smart-dmx-kiosk.rules" /etc/udev/rules.d/99-smart-dmx-kiosk.rules
install -m 644 "$src/deploy/smart-dmx-kiosk.pam" /etc/pam.d/smart-dmx-kiosk
# Criteri di Chromium: niente popup di traduzione, password, notifiche o accesso a Google sullo schermo locale.
install -d -m 755 /etc/chromium/policies/managed
install -m 644 "$src/deploy/kiosk-chromium-policy.json" /etc/chromium/policies/managed/smart-dmx-kiosk.json
install -d -m 755 /usr/share/plymouth/themes/smart-dmx
install -m 644 "$src/deploy/plymouth/smart-dmx.plymouth" "$src/deploy/plymouth/smart-dmx.script" /usr/share/plymouth/themes/smart-dmx/
install -m 644 "$src/public/icon-512.png" /usr/share/plymouth/themes/smart-dmx/logo.png
udevadm control --reload-rules 2>/dev/null || true
systemctl daemon-reload
if [[ -x /usr/bin/python3 ]]; then
  systemctl enable --now smart-dmx-djlink.socket || echo 'Socket Pro DJ Link non disponibile. Vedi la guida XDJ-XZ.' >&2
else
  echo 'Per Pro DJ Link serve /usr/bin/python3. Vedi la guida XDJ-XZ.' >&2
fi
systemctl enable --now smart-dmx
if ! wait_service_health "$node_bin"; then
  echo 'Il controller aggiornato non risponde a /health.' >&2
  exit 1
fi
systemctl enable --now smart-dmx-ota.path
systemctl enable --now "${power_paths[@]}"
systemctl enable --now smart-dmx-terminal.path
