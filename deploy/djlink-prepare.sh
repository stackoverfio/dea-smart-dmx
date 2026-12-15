#!/usr/bin/env bash
set -euo pipefail

iface="${1:-}"
if [[ $EUID != 0 || ! $iface =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$ ]]; then
  echo 'Uso: sudo smart-dmx-prepara-djlink INTERFACCIA_USB' >&2
  exit 1
fi
device="/sys/class/net/$iface"
if [[ ! -e "$device/device" || $(cat "$device/type") != 1 || -e "$device/master" ]] ||
   [[ ! $(readlink -f "$device/device") =~ /usb[0-9]+/ ]]; then
  echo 'Serve un adattatore Ethernet USB dedicato, fuori da bridge o bond.' >&2
  exit 1
fi
if [[ $(cat "$device/carrier" 2>/dev/null || true) == 1 ]]; then
  echo 'Scollega il cavo Ethernet da questo adattatore prima di prepararlo.' >&2
  exit 1
fi
command -v tc >/dev/null
nmcli device set "$iface" managed no
ip link set dev "$iface" down
ip address flush dev "$iface"
if [[ -e "/proc/sys/net/ipv6/conf/$iface/disable_ipv6" ]]; then
  printf '1\n' > "/proc/sys/net/ipv6/conf/$iface/disable_ipv6"
fi
if ! tc qdisc show dev "$iface" | grep -q '^qdisc clsact '; then
  tc qdisc add dev "$iface" clsact
fi
tc filter replace dev "$iface" egress pref 1 handle 1 protocol all matchall action drop
ip link set dev "$iface" arp off up
printf 'Ricezione pronta su %s. Ora collega il cavo dalla porta LINK (EXTENSION).\n' "$iface"
