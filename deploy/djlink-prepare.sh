#!/usr/bin/env bash
set -euo pipefail

# --avvio è usato dalla regola udev all'inserimento dell'adattatore: l'interfaccia è ancora giù e
# NetworkManager la ignora già, quindi i filtri si applicano prima che possa trasmettere.
boot=no
if [[ "${1:-}" == --avvio ]]; then boot=yes; shift; fi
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
if [[ "$boot" == no && $(cat "$device/carrier" 2>/dev/null || true) == 1 ]]; then
  echo 'Scollega il cavo Ethernet da questo adattatore prima di prepararlo.' >&2
  exit 1
fi
if ! command -v tc >/dev/null; then
  echo 'Manca il comando tc: installa iproute2.' >&2
  exit 1
fi
if [[ "$boot" == yes ]]; then
  nmcli device set "$iface" managed no 2>/dev/null || true
else
  nmcli device set "$iface" managed no
fi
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
if [[ "$boot" == no ]]; then
  # Rende la preparazione permanente per questo adattatore (per indirizzo MAC): dopo un riavvio o un nuovo
  # inserimento NetworkManager lo ignora e udev riapplica i filtri prima che l'interfaccia salga.
  mac="$(cat "$device/address")"
  if [[ $mac =~ ^[0-9a-f]{2}(:[0-9a-f]{2}){5}$ ]]; then
    conf=/etc/NetworkManager/conf.d/90-smart-dmx-djlink.conf
    rules=/etc/udev/rules.d/90-smart-dmx-djlink.rules
    if ! grep -Fqs "mac:$mac" "$conf"; then
      macs="$( { grep -Eo 'mac:[0-9a-f:]{17}' "$conf" 2>/dev/null || true; printf 'mac:%s\n' "$mac"; } | sort -u | paste -sd ';')"
      printf '[keyfile]\nunmanaged-devices=%s\n' "$macs" > "$conf"
      nmcli general reload conf 2>/dev/null || true
    fi
    if ! grep -Fqs "$mac" "$rules"; then
      printf 'ACTION=="add", SUBSYSTEM=="net", ATTR{address}=="%s", RUN+="/usr/local/sbin/smart-dmx-prepara-djlink --avvio %%k"\n' "$mac" >> "$rules"
      udevadm control --reload 2>/dev/null || true
    fi
    printf 'Preparazione resa permanente per %s (MAC %s).\n' "$iface" "$mac"
  fi
fi
