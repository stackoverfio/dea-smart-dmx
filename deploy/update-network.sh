#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
umask 077

fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ $EUID == 0 ]] || fail 'Avvia il comando con sudo.'
systemctl is-active --quiet NetworkManager.service || fail 'Serve NetworkManager attivo.'

wan=sdmx-update
profiles="$(nmcli -t --escape no -f UUID,NAME connection show)"
wan_id=
artnet_id=
while IFS=: read -r candidate name; do
  case "$name" in
    'Smart DMX Internet')
      [[ -z "$wan_id" ]] || fail 'Ci sono più profili Smart DMX Internet.'
      wan_id="$candidate"
      ;;
    'Smart DMX Art-Net')
      [[ "$(nmcli -g connection.autoconnect connection show uuid "$candidate")" == yes ]] || continue
      [[ -z "$artnet_id" ]] || fail 'Ci sono più profili Art-Net automatici. Verifica la rete con nmcli.'
      artnet_id="$candidate"
      ;;
  esac
done <<< "$profiles"

if [[ ${1:-} == --off ]]; then
  if [[ -n "$wan_id" ]]; then nmcli connection delete uuid "$wan_id"; fi
  exit 0
fi

[[ -n "$artnet_id" ]] || fail 'Configura prima Ethernet Art-Net con il wizard di rete.'
eth="$(nmcli -g connection.interface-name connection show uuid "$artnet_id")"
[[ "$eth" =~ ^[a-zA-Z0-9_.-]{1,15}$ && "$eth" != "$wan" ]] ||
  fail 'Il profilo Art-Net non ha un’interfaccia Ethernet valida.'
[[ "$(nmcli -g ipv4.method connection show uuid "$artnet_id")" == manual ]] ||
  fail 'Il profilo Art-Net deve avere un indirizzo statico.'
if [[ -n "$wan_id" ]]; then
  [[ "$(nmcli -g connection.type connection show uuid "$wan_id")" == macvlan &&
     "$(nmcli -g connection.interface-name connection show uuid "$wan_id")" == "$wan" ]] ||
    fail 'Il profilo Smart DMX Internet non è una macvlan compatibile.'
elif [[ -e "/sys/class/net/$wan" ]]; then
  fail "L'interfaccia $wan è già usata da un altro profilo."
fi

if ! command -v nft >/dev/null; then
  apt-get update
  apt-get install -y --no-install-recommends nftables
fi
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT

cat > "$scratch/updates.nft" <<'RULES'
add table inet smart_dmx_updates
delete table inet smart_dmx_updates
table inet smart_dmx_updates {
 chain input {
  type filter hook input priority -10; policy accept;
  iifname "sdmx-update" udp sport 67 udp dport 68 accept
  iifname "sdmx-update" udp dport 6454 drop
  iifname "sdmx-update" ct state established,related accept
  iifname "sdmx-update" drop
 }
 chain forward {
  type filter hook forward priority -10; policy accept;
  iifname "sdmx-update" drop
  oifname "sdmx-update" drop
 }
 chain output {
  type filter hook output priority -10; policy accept;
  oifname "sdmx-update" udp dport 6454 drop
 }
}
RULES
nft --check -f "$scratch/updates.nft"
install -d -m 755 /etc/smart-dmx
install -m 644 "$scratch/updates.nft" /etc/smart-dmx/updates.nft
cat > /etc/systemd/system/smart-dmx-updates-network.service <<'UNIT'
[Unit]
Description=Smart DMX DHCP interface isolation
After=nftables.service
Before=NetworkManager.service

[Service]
Type=oneshot
ExecStart=/usr/sbin/nft -f /etc/smart-dmx/updates.nft
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable smart-dmx-updates-network.service
systemctl restart smart-dmx-updates-network.service

options=(macvlan.parent "$eth" macvlan.mode private
  connection.autoconnect yes connection.autoconnect-retries 0
  ipv4.method auto ipv4.may-fail no ipv4.dhcp-timeout 15 ipv4.route-metric 2048
  ipv6.method disabled)
if [[ -z "$wan_id" ]]; then
  nmcli connection add type macvlan ifname "$wan" con-name 'Smart DMX Internet' "${options[@]}"
else
  previous_parent="$(nmcli -g macvlan.parent connection show uuid "$wan_id")"
  nmcli connection modify uuid "$wan_id" "${options[@]}"
  if [[ "$previous_parent" != "$eth" ]]; then
    nmcli connection down uuid "$wan_id" >/dev/null 2>&1 || true
    nmcli --wait 0 connection up uuid "$wan_id" >/dev/null 2>&1 || true
  fi
fi
printf '%s\n' 'DHCP configurato su sdmx-update. Ethernet Art-Net mantiene il suo profilo statico.'
