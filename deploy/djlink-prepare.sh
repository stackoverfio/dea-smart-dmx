#!/usr/bin/env bash
set -euo pipefail

# --avvio è usato da systemd quando ricompare un adattatore già configurato.
boot=no usb_console=no
case "${1:-}" in
  --avvio) boot=yes; shift ;;
  --usb-console) usb_console=yes; shift ;;
esac
iface="${1:-}"
if [[ $EUID != 0 || ! $iface =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$ ]]; then
  echo 'Uso: sudo smart-dmx-prepara-djlink [--usb-console] INTERFACCIA_USB' >&2
  exit 1
fi
device="/sys/class/net/$iface"
if [[ ! -e "$device/device" || $(cat "$device/type") != 1 || -e "$device/master" ]] ||
   [[ ! $(readlink -f "$device/device") =~ /usb[0-9]+/ ]]; then
  echo 'Serve un adattatore Ethernet USB dedicato, fuori da bridge o bond.' >&2
  exit 1
fi
if [[ "$usb_console" == yes ]]; then
  properties="$(udevadm info --query=property --path="$device")"
  if ! grep -Fxq 'ID_VENDOR_ID=2b73' <<< "$properties" || ! grep -Fxq 'ID_MODEL_ID=0007' <<< "$properties"; then
    echo '--usb-console accetta soltanto l’interfaccia USB integrata Pioneer.' >&2
    exit 1
  fi
elif [[ "$boot" == no && $(cat "$device/carrier" 2>/dev/null || true) == 1 ]]; then
  echo 'Scollega il cavo Ethernet da questo adattatore prima di prepararlo.' >&2
  exit 1
fi
exec 9>/run/smart-dmx-djlink-active.lock
flock -n 9 || { echo 'Termina prima la prova Pro DJ Link attiva.' >&2; exit 1; }
# Nel caso USB integrato il link è già attivo: blocca l’uscita prima di cambiare la configurazione.
if ! tc qdisc show dev "$iface" | grep -q '^qdisc clsact '; then
  tc qdisc add dev "$iface" clsact
fi
existing="$(tc filter show dev "$iface" egress pref 1)"
if [[ -z "$existing" ]]; then
  tc filter add dev "$iface" egress pref 1 handle 1 protocol all matchall action drop
elif ! grep -q 'protocol all pref 1 matchall.*handle 0x1' <<< "$existing" ||
     ! grep -q 'gact action drop' <<< "$existing"; then
  echo 'Filtro Ethernet preesistente: configurazione annullata.' >&2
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
if [[ "$boot" == no ]]; then
  # Rende la preparazione permanente per questo adattatore (per indirizzo MAC): dopo un riavvio o un nuovo
  # inserimento NetworkManager lo ignora e udev riapplica i filtri prima che l'interfaccia salga.
  mac="$(cat "$device/address")"
  if [[ $mac =~ ^[0-9a-f]{2}(:[0-9a-f]{2}){5}$ ]]; then
    conf=/etc/NetworkManager/conf.d/90-smart-dmx-djlink.conf
    rules=/etc/udev/rules.d/90-smart-dmx-djlink.rules
    if ! grep -Fqs "mac:$mac" "$conf"; then
      macs="$( { grep -Eo 'mac:[0-9a-f:]{17}' "$conf" 2>/dev/null || true; printf 'mac:%s\n' "$mac"; } | sort -u | paste -sd ';')"
      temp="$(mktemp "${conf}.XXXXXX")"
      printf '[keyfile]\nunmanaged-devices=%s\n' "$macs" > "$temp"
      chmod 644 "$temp"
      mv -f -- "$temp" "$conf"
      nmcli general reload conf
    fi
    temp="$(mktemp "${rules}.XXXXXX")"
    if [[ -f "$rules" ]]; then awk -v mac="$mac" 'index($0,mac)==0' "$rules" > "$temp"; fi
    printf 'ACTION=="add", SUBSYSTEM=="net", ATTR{address}=="%s", TAG+="systemd", ENV{SYSTEMD_WANTS}+="smart-dmx-djlink-prepare@$name.service"\n' "$mac" >> "$temp"
    chmod 644 "$temp"
    mv -f -- "$temp" "$rules"
    udevadm control --reload
    printf 'Preparazione resa permanente per %s (MAC %s).\n' "$iface" "$mac"
  fi
fi
ip link set dev "$iface" arp off up
printf 'Ricezione pronta su %s.\n' "$iface"
