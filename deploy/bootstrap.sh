#!/usr/bin/env bash
set -euo pipefail

fail() { printf '%s\n' "$*" >&2; exit 1; }

[[ $# -le 1 ]] || fail 'Uso: sudo bash install.sh [--rete | --solo-app | --dhcp-update]'
network=ask
case "${1:-}" in
  '') ;;
  --rete) network=yes ;;
  --solo-app) network=no ;;
  --dhcp-update) network=updates ;;
  --help)
    printf '%s\n' 'Uso: sudo bash install.sh [--rete | --solo-app | --dhcp-update]' \
      'Installa DEA SMART DMX e, se richiesto, configura la rete.' \
      'Usa --dhcp-update per aggiungere DHCP al profilo Art-Net esistente.'
    exit 0 ;;
  *) fail 'Uso: sudo bash install.sh [--rete | --solo-app | --dhcp-update]' ;;
esac
if [[ "$network" == yes && ! -t 0 ]]; then
  fail 'Usa --rete da una console interattiva.'
fi
[[ ${EUID} == 0 ]] || fail 'Avvia questo script con sudo bash.'
[[ "$(uname -m)" == aarch64 && "$(getconf LONG_BIT)" == 64 ]] ||
  fail 'Serve Raspberry Pi OS a 64 bit su Raspberry Pi 4 o 5.'
command -v systemctl >/dev/null || fail 'Questo installatore richiede Raspberry Pi OS con systemd.'

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
script_file="$script_dir/$(basename -- "${BASH_SOURCE[0]}")"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT

payload="$(awk '$0=="__SMART_DMX_ARCHIVE__"{print NR+1; exit}' "$script_file")"
if [[ -n "$payload" ]]; then
  printf '%s\n' 'Estrazione di DEA SMART DMX...'
  tail -n +"$payload" "$script_file" | base64 --decode | tar -xzf - -C "$scratch"
  project="$scratch/smart-dmx"
elif [[ -f "$script_dir/smart-dmx/deploy/install.sh" ]]; then
  project="$script_dir/smart-dmx"
elif [[ -f "$script_dir/deploy/install.sh" ]]; then
  project="$script_dir"
elif [[ -f "$script_dir/install.sh" && -f "$script_dir/../server/app.mjs" && "$(basename -- "$script_dir")" == deploy ]]; then
  project="$(cd -- "$script_dir/.." && pwd)"
else
  fail 'Non trovo DEA SMART DMX. Estrai per intero lo ZIP e lancia install.sh dalla cartella estratta.'
fi
[[ -f "$project/deploy/install.sh" && -f "$project/server/app.mjs" && -f "$project/public/index.html" ]] ||
  fail 'Il pacchetto di DEA SMART DMX è incompleto.'

node_version='v24.24.0'
node_archive="node-${node_version}-linux-arm64.tar.xz"
node_sha='1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31'
runtime_dir="/usr/local/lib/smart-dmx/node-${node_version}/bin"

node_works() {
  [[ -x "$1" ]] && "$1" -e '
    const [major,minor]=process.versions.node.split(".").map(Number)
    if(process.arch!=="arm64"||major!==24||minor<14)process.exit(1)
    require("node:sqlite")
  ' >/dev/null 2>&1
}

node_bin=''
for candidate in "$runtime_dir/node" /usr/local/bin/node /usr/bin/node; do
  if node_works "$candidate"; then node_bin="$candidate"; break; fi
done
if [[ -z "$node_bin" ]]; then
  printf 'Installazione di Node.js %s ARM64...\n' "$node_version"
  if ! command -v curl >/dev/null || ! command -v xz >/dev/null; then
    apt-get update
    apt-get install -y --no-install-recommends ca-certificates curl xz-utils
  fi
  curl -fLsS --retry 2 -o "$scratch/$node_archive" "https://nodejs.org/dist/$node_version/$node_archive"
  printf '%s  %s\n' "$node_sha" "$scratch/$node_archive" | sha256sum --check --status ||
    fail 'Il checksum di Node.js non corrisponde. Ripeti il download.'
  tar -xJf "$scratch/$node_archive" -C "$scratch" "node-$node_version-linux-arm64/bin/node"
  node_works "$scratch/node-$node_version-linux-arm64/bin/node" || fail 'Node.js non è compatibile con questo sistema.'
  install -d -m 755 "$runtime_dir"
  install -m 755 "$scratch/node-$node_version-linux-arm64/bin/node" "$runtime_dir/node"
  node_bin="$runtime_dir/node"
fi
printf 'Uso Node.js %s\n' "$("$node_bin" --version)"

if systemctl cat smart-dmx.service >/dev/null 2>&1; then
  printf '%s\n' 'Aggiornamento di DEA SMART DMX con backup del database...'
  entry="$project/deploy/update.sh"
else
  printf '%s\n' 'Installazione del servizio DEA SMART DMX...'
  entry="$project/deploy/install.sh"
fi
PATH="$(dirname -- "$node_bin"):$PATH" bash "$entry"

source "$project/deploy/service-health.sh"
read_service_endpoint
printf '\nApri dal browser sulla stessa rete: %s://%s.local:%s\n' "$scheme" "$(hostname -s)" "$port"
printf 'Indirizzi del Raspberry: %s\n' "$(hostname -I)"
printf '%s\n' 'Per leggere la chiave di accesso: sudo cat /var/lib/smart-dmx/access-key'
printf '%s\n' 'Per caricare i tuoi show: Impostazioni → Ripristino JSON.'
if [[ "$network" == ask && -t 0 ]]; then
  read -r -p 'Configurare ora hotspot Wi-Fi ed Ethernet Art-Net? [s/N] ' choice || choice=n
  case "$choice" in s|S|si|SI) network=yes ;; esac
fi
if [[ "$network" == yes ]]; then
  data=/var/lib/smart-dmx
  if [[ "$service_env" =~ (^|[[:space:]])DMX_DATA=([^[:space:]]+)($|[[:space:]]) ]]; then data="${BASH_REMATCH[2]}"; fi
  bash "$project/deploy/network-wizard.sh" "$node_bin" "$scheme" "$bind_address" "$port" "$data" "$listen_address"
  echo 'Secondo hotspot USB a 5 GHz opzionale. Dalla console locale esegui sudo smart-dmx-wifi --check e poi sudo smart-dmx-wifi.'
elif [[ "$network" == updates ]]; then
  bash "$project/deploy/update-network.sh"
fi
exit 0
