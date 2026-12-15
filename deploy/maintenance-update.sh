#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
umask 077

fail() { printf '%s\n' "$*" >&2; exit 1; }
usage() {
  printf '%s\n' 'sudo smart-dmx-aggiorna /percorso/Installa-Smart-DMX-Raspberry.sh' \
    'sudo smart-dmx-aggiorna https://…/Installa-Smart-DMX-Raspberry.sh SHA256'
}
check_installer() {
  local marker
  marker="$(awk '$0=="__SMART_DMX_ARCHIVE__"{print NR; exit}' "$1")"
  [[ -n "$marker" ]] || fail 'Usa lo script autonomo Installa-Smart-DMX-Raspberry.sh.'
}

if [[ ${1:-} == --help ]]; then usage; exit 0; fi
[[ $EUID == 0 ]] || fail 'Avvia il comando con sudo.'
source_file=${1:-}
checksum=${2:-}
case "$source_file" in
  https://*)
    [[ $# == 2 && "$checksum" =~ ^[0-9a-fA-F]{64}$ ]] ||
      fail 'Per un download HTTPS serve anche lo SHA-256 della release.'
    command -v curl >/dev/null || fail 'Per scaricare la release serve curl.'
    ;;
  *)
    [[ $# == 1 && -f "$source_file" && -r "$source_file" ]] || { usage >&2; exit 1; }
    check_installer "$source_file"
    ;;
esac
exec 9>/run/lock/smart-dmx-aggiorna.lock
flock -n 9 || fail 'Un aggiornamento Smart DMX è già in corso.'

installer="$source_file"
if [[ "$source_file" == https://* ]]; then
  wan=sdmx-update
  systemctl is-active --quiet smart-dmx-updates-network.service ||
    fail 'Abilita la rete aggiornamenti con --dhcp-update nell’installatore.'
  online=no
  for attempt in {1..15}; do
    gateway="$(ip -4 route show default dev "$wan" 2>/dev/null || true)"
    if [[ -n "$gateway" ]] &&
      [[ "$(nmcli -g GENERAL.CONNECTION device show "$wan" 2>/dev/null)" == 'Smart DMX Internet' ]] &&
      [[ -n "$(nmcli -g DHCP4.OPTION device show "$wan" 2>/dev/null)" ]]; then
      online=yes
      break
    fi
    sleep 1
  done
  [[ "$online" == yes ]] || fail 'Aggiornamento online indisponibile. Collega una LAN con DHCP e accesso a Internet.'

  scratch="$(mktemp -d)"
  trap 'rm -rf -- "$scratch"' EXIT
  installer="$scratch/installer.sh"
  curl -q --ipv4 --interface "$wan" --noproxy '*' --proto '=https' --proto-redir '=https' --fail --location --silent --show-error \
    --connect-timeout 15 --max-time 180 --output "$installer" -- "$source_file"
  printf '%s  %s\n' "${checksum,,}" "$installer" | sha256sum --check --status ||
    fail 'Lo SHA-256 del pacchetto non corrisponde.'
  check_installer "$installer"
fi

bash "$installer" --solo-app
