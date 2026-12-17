#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
umask 077

node_bin=$1
scheme=$2
api_host=$3
port=$4
data=$5
listen_host=$6
plan="$(dirname -- "$0")/network-plan.mjs"
profiles=/etc/NetworkManager/system-connections
fail() { printf '%s\n' "$*" >&2; exit 1; }
prompt() {
  local answer
  read -r -p "$1 [$2]: " answer || return 1
  REPLY="${answer:-$2}"
}
[[ -t 0 ]] || fail 'Avvia il wizard da un terminale interattivo.'
command -v nmcli >/dev/null && systemctl is-active --quiet NetworkManager.service ||
  fail 'Serve Raspberry Pi OS con NetworkManager attivo.'

printf '\n%s\n' 'Configurazione hotspot Wi-Fi e rete Art-Net'
nmcli device status
printf '%s\n' 'Se SSH usa una delle interfacce che cambi, la sessione può cadere.' \
  'Usa la console locale per poter confermare. Senza conferma NetworkManager ripristina la rete.'
prompt 'Interfaccia Wi-Fi' wlan0; wifi="$REPLY"
prompt 'Interfaccia Ethernet' eth0; eth="$REPLY"
for iface in "$wifi" "$eth"; do
  [[ "$iface" =~ ^[a-zA-Z0-9_.-]{1,15}$ ]] || fail 'Nome interfaccia non valido.'
done
[[ "$wifi" != "$eth" ]] || fail 'Scegli due interfacce diverse.'
[[ "$(nmcli -g GENERAL.TYPE device show "$wifi")" == wifi ]] || fail 'Interfaccia Wi-Fi non trovata.'
[[ "$(nmcli -g GENERAL.TYPE device show "$eth")" == ethernet ]] || fail 'Interfaccia Ethernet non trovata.'
prompt 'Nome hotspot (SSID)' SmartDMX; ssid="$REPLY"
[[ "$ssid" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.\ -]{0,31}$ ]] || fail 'SSID: usa fino a 32 caratteri tra lettere, numeri, punti, spazi, trattini e underscore.'
IFS= read -r -s -p 'Password Wi-Fi (8–63 caratteri): ' pass; printf '\n'
IFS= read -r -s -p 'Ripeti la password Wi-Fi: ' again; printf '\n'
[[ "$pass" == "$again" && "$pass" =~ ^[[:print:]]{8,63}$ && "$pass" != ' '* && "$pass" != *' ' ]] ||
  fail 'Le password devono coincidere. Usa da 8 a 63 caratteri ASCII, senza spazi alle estremità.'
unset again
prompt 'IP Wi-Fi del Pi con prefisso' 192.168.50.1/24; hotspot="$REPLY"
prompt 'IP Ethernet del Pi con prefisso' 10.20.30.1/24; ethernet="$REPLY"
prompt 'IP del nodo Art-Net' 10.20.30.2; gateway="$REPLY"
validated="$("$node_bin" "$plan" validate "$hotspot" "$ethernet" "$gateway")"
read -r browser_ip discovery <<< "$validated"
case "$listen_host" in
  0.0.0.0|::|"$browser_ip") ;;
  *) fail 'Smart DMX è in ascolto su un altro indirizzo. Imposta DMX_HOST=0.0.0.0 nel servizio e riprova.' ;;
esac
prompt 'Isolare la rete Art-Net dal Wi-Fi? (s/n)' s
case "$REPLY" in
  s|S|si|SI) isolate=yes ;;
  n|N|no|NO) isolate=no ;;
  *) fail 'Risposta non valida.' ;;
esac
prompt 'Aggiungere un client DHCP separato per gli aggiornamenti? (s/n)' s
case "$REPLY" in
  s|S|si|SI) update_dhcp=yes ;;
  n|N|no|NO) update_dhcp=no ;;
  *) fail 'Risposta non valida.' ;;
esac
printf '\nHotspot %s su %s — %s\nEthernet %s — %s\nNodo Art-Net %s · discovery %s\nIsolamento: %s\nDHCP aggiornamenti: %s\n' \
  "$ssid" "$wifi" "$hotspot" "$eth" "$ethernet" "$gateway" "$discovery" "$isolate" "$update_dhcp"
prompt 'Applicare queste impostazioni? (s/n)' n
case "$REPLY" in s|S|si|SI) ;; *) printf '%s\n' 'Configurazione di rete annullata.'; exit 0 ;; esac

scratch="$(mktemp -d)"
wifi_id="$(cat /proc/sys/kernel/random/uuid)"
eth_id="$(cat /proc/sys/kernel/random/uuid)"
wifi_file="$profiles/smart-dmx-hotspot-$wifi_id.nmconnection"
eth_file="$profiles/smart-dmx-artnet-$eth_id.nmconnection"
accepted=no
cleanup() {
  if [[ "$accepted" == no ]]; then
    nmcli connection delete uuid "$wifi_id" >/dev/null 2>&1 || true
    nmcli connection delete uuid "$eth_id" >/dev/null 2>&1 || true
    rm -f -- "$wifi_file" "$eth_file"
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

firewall=no
if [[ "$isolate" == yes ]] || systemctl cat smart-dmx-isolation.service >/dev/null 2>&1; then
  firewall=yes
  if ! command -v nft >/dev/null; then
    apt-get update
    apt-get install -y --no-install-recommends nftables
  fi
  {
    printf '%s\n' 'add table inet smart_dmx_isolation' 'delete table inet smart_dmx_isolation'
    if [[ "$isolate" == yes ]]; then
      printf '%s\n' 'table inet smart_dmx_isolation {' \
        ' chain forward { type filter hook forward priority -10; policy accept;' \
        "  iifname \"$wifi\" oifname \"$eth\" drop" \
        "  iifname \"$eth\" oifname \"$wifi\" drop" ' }' \
        ' chain input { type filter hook input priority -10; policy accept;' \
        "  iifname \"$wifi\" udp dport 6454 drop" ' }' '}'
    fi
  } > "$scratch/isolation.nft"
  nft --check -f "$scratch/isolation.nft"
fi

escape_pass="${pass//\\/\\\\}"
{
  printf '[connection]\nid=Smart DMX Hotspot\nuuid=%s\ntype=wifi\ninterface-name=%s\nautoconnect=false\nautoconnect-priority=999\n' "$wifi_id" "$wifi"
  printf '[wifi]\nmode=ap\npowersave=2\nssid=%s\n[wifi-security]\nkey-mgmt=wpa-psk\nproto=rsn;\npairwise=ccmp;\ngroup=ccmp;\nwps-method=1\npsk=%s\n' "$ssid" "$escape_pass"
  printf '[ipv4]\nmethod=shared\naddress1=%s\nnever-default=true\n[ipv6]\nmethod=disabled\n' "$hotspot"
} > "$wifi_file"
unset pass escape_pass
{
  printf '[connection]\nid=Smart DMX Art-Net\nuuid=%s\ntype=ethernet\ninterface-name=%s\nautoconnect=false\nautoconnect-priority=999\n' "$eth_id" "$eth"
  printf '[ipv4]\nmethod=manual\naddress1=%s\nnever-default=true\n[ipv6]\nmethod=disabled\n' "$ethernet"
} > "$eth_file"
nmcli connection load "$wifi_file" "$eth_file"

printf 'Prova a collegarti a %s e ad aprire %s://%s:%s. Poi conferma qui entro 150 secondi.\n' "$ssid" "$scheme" "$browser_ip" "$port"
# Il controllo dei profili attivi avviene dentro il checkpoint: se fallisce, NetworkManager ripristina la rete
# precedente. Dopo la conferma i profili nuovi non vanno più cancellati, altrimenti il Pi resterebbe senza rete.
nmcli device checkpoint --timeout 150 "$eth" "$wifi" -- bash -c '
  nmcli --wait 25 connection up uuid "$1" ifname "$2" &&
  nmcli --wait 25 connection up uuid "$3" ifname "$4" &&
  active="$(nmcli -t --escape no -f UUID,DEVICE connection show --active)" &&
  grep -Fxq "$1:$2" <<< "$active" && grep -Fxq "$3:$4" <<< "$active" ||
  { echo "I profili nuovi non sono attivi." >&2; exit 1; }
' bash "$eth_id" "$eth" "$wifi_id" "$wifi" || fail 'Modifiche di rete annullate.'
accepted=yes

if [[ "$firewall" == yes ]]; then
  install -d -m 755 /etc/smart-dmx
  install -m 644 "$scratch/isolation.nft" /etc/smart-dmx/network-isolation.nft
  cat > /etc/systemd/system/smart-dmx-isolation.service <<'UNIT'
[Unit]
Description=Smart DMX Art-Net network isolation
After=nftables.service
Before=NetworkManager.service

[Service]
Type=oneshot
ExecStart=/usr/sbin/nft -f /etc/smart-dmx/network-isolation.nft
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable smart-dmx-isolation.service
  systemctl restart smart-dmx-isolation.service
fi

nmcli connection modify uuid "$eth_id" connection.autoconnect yes
nmcli connection modify uuid "$wifi_id" connection.autoconnect yes
for previous in "$profiles"/smart-dmx-{hotspot,artnet}-*.nmconnection; do
  [[ -f "$previous" && "$previous" != "$wifi_file" && "$previous" != "$eth_file" ]] || continue
  old_id="$(sed -n 's/^uuid=//p' "$previous" | head -n 1)"
  [[ "$old_id" =~ ^[0-9a-f-]{36}$ ]] || continue
  nmcli connection modify uuid "$old_id" connection.autoconnect no || true
done

printf '\nWi-Fi %s · apri %s://%s:%s\n' "$ssid" "$scheme" "$browser_ip" "$port"
if "$node_bin" "$plan" configure "$scheme" "$api_host" "$port" "$data" "$gateway" "$discovery"; then
  printf '%s\n' 'Destinazione Art-Net salvata nello show attivo.'
else
  printf 'In Smart DMX salva manualmente IP nodo %s e broadcast discovery %s.\n' "$gateway" "$discovery"
fi
update_network="$(dirname -- "$0")/update-network.sh"
if [[ "$update_dhcp" == yes ]]; then
  bash "$update_network"
else
  bash "$update_network" --off
fi
