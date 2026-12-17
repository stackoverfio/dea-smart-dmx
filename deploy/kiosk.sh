#!/usr/bin/env bash
# smart-dmx-kiosk: schermo locale di DEA SMART DMX (monitor HDMI o display sul Raspberry Pi).
set -euo pipefail
unit=smart-dmx-kiosk.service
kiosk_user=smart-dmx-kiosk
etc_dir=/etc/smart-dmx
token_file="$etc_dir/kiosk-token"
run_dir=/run/smart-dmx-kiosk
kiosk_vt=7
term_vt=2
marker_start='# >>> DEA SMART DMX kiosk'
marker_end='# <<< DEA SMART DMX kiosk'
# Parametri del boot silenzioso aggiunti a cmdline.txt (e tolti da "boot-silenzioso off").
silent_args=(quiet splash loglevel=3 logo.nologo vt.global_cursor_default=0 plymouth.ignore-serial-consoles
  consoleblank=0 console=tty3)
self="$(readlink -f "${BASH_SOURCE[0]}")"

usage() {
  cat <<'TXT'
Uso: smart-dmx-kiosk COMANDO

  avvia [--forza]   apre l'interfaccia sul monitor (anche se collegato a Pi acceso)
                    --forza: avvia anche se il monitor non viene rilevato
  ferma             chiude l'interfaccia e mostra il login del terminale
  riavvia           riapre il browser (es. dopo un cambio di scala)
  terminale         passa al terminale (tty2) lasciando l'interfaccia aperta
  schermo           torna all'interfaccia (la avvia se serve)
  stato             mostra lo stato del kiosk, del monitor e del boot silenzioso
  auto on|off       avvio automatico al boot e quando colleghi un monitor
  boot-silenzioso on|off
                    logo e caricamento al posto delle scritte di avvio
  installa          installa Chromium, cage e il logo di avvio, poi attiva il kiosk
  rimuovi           disattiva il kiosk e ripristina il boot normale

Scorciatoie da tastiera sullo schermo: Ctrl+Alt+F2 terminale, Ctrl+Alt+F7 interfaccia.
TXT
}
say() { printf '%s\n' "$*"; }
fail() { printf '%s\n' "$*" >&2; exit 1; }
as_root() { if [[ "$EUID" != 0 ]]; then exec sudo -- "$self" "$@"; fi; }

monitor_connected() {
  if [[ -e "$run_dir/forza" ]]; then return 0; fi
  local status
  for status in /sys/class/drm/card*-HDMI-A-*/status /sys/class/drm/card*-DSI-*/status /sys/class/drm/card*-DPI-*/status; do
    if [[ -r "$status" && "$(< "$status")" == connected ]]; then return 0; fi
  done
  return 1
}
monitor_names() {
  local status names=()
  for status in /sys/class/drm/card*-*/status; do
    if [[ -r "$status" && "$(< "$status")" == connected ]]; then
      names+=("$(basename "$(dirname "$status")" | sed 's/^card[0-9]*-//')")
    fi
  done
  if [[ ${#names[@]} -gt 0 ]]; then say "${names[*]}"; else say nessuno; fi
}
browser_bin() {
  local candidate
  for candidate in /usr/bin/chromium /usr/bin/chromium-browser; do
    if [[ -x "$candidate" ]]; then say "$candidate"; return 0; fi
  done
  return 1
}
installed() { [[ -x /usr/bin/cage ]] && browser_bin >/dev/null && id "$kiosk_user" >/dev/null 2>&1; }
need_installed() { installed || fail 'Kiosk non installato: esegui prima "sudo smart-dmx-kiosk installa" (serve Internet).'; }
switch_vt() { if command -v chvt >/dev/null; then chvt "$1" || true; fi; }

boot_dir() {
  local dir
  for dir in /boot/firmware /boot; do
    if [[ -f "$dir/cmdline.txt" ]]; then say "$dir"; return 0; fi
  done
  return 1
}
# cmdline.txt spesso non ha l'a capo finale: read restituirebbe errore e set -e fermerebbe tutto.
read_args() { local -n into="$1"; into=(); read -r -a into < "$2" || [[ ${#into[@]} -gt 0 ]]; }
in_list() { local item="$1"; shift; local other; for other in "$@"; do [[ "$other" == "$item" ]] && return 0; done; return 1; }
# Parametri che il boot silenzioso sostituisce (vengono rimessi da "off" se c'erano in origine).
replaced_arg() {
  case "$1" in
    console=tty1|quiet|splash|loglevel=*|logo.nologo|vt.global_cursor_default=*|plymouth.ignore-serial-consoles|consoleblank=*|console=tty3) return 0;;
  esac
  return 1
}
write_cmdline() {
  local dir="$1" line="$2"
  [[ "$line" == *root=* ]] || fail 'cmdline.txt risultante non valido: nessuna modifica fatta.'
  printf '%s\n' "$line" > "$dir/cmdline.txt.smart-dmx-nuovo"
  sync
  mv -f -- "$dir/cmdline.txt.smart-dmx-nuovo" "$dir/cmdline.txt"
  sync
}
silent_state() {
  local dir; dir="$(boot_dir)" || { say 'non disponibile'; return; }
  if grep -qw splash "$dir/cmdline.txt" && grep -qx "$marker_start" "$dir/config.txt" 2>/dev/null; then say attivo; else say spento; fi
}
silent_on() {
  local dir; dir="$(boot_dir)" || fail 'cmdline.txt non trovato: boot silenzioso non disponibile.'
  local original="$dir/cmdline.txt.smart-dmx-originale"
  if [[ ! -f "$original" ]]; then cp -p -- "$dir/cmdline.txt" "$original"; fi
  local -a current result=()
  read_args current "$dir/cmdline.txt" || fail 'cmdline.txt vuoto o illeggibile: nessuna modifica fatta.'
  local arg
  for arg in "${current[@]}"; do replaced_arg "$arg" || result+=("$arg"); done
  result+=("${silent_args[@]}")
  write_cmdline "$dir" "${result[*]}"
  if [[ -f "$dir/config.txt" ]] && ! grep -qx "$marker_start" "$dir/config.txt"; then
    printf '\n%s\n[all]\ndisable_splash=1\n%s\n' "$marker_start" "$marker_end" >> "$dir/config.txt"
    sync
  fi
  say 'Boot silenzioso attivo: al prossimo riavvio logo e caricamento al posto delle scritte.'
}
silent_off() {
  local dir; dir="$(boot_dir)" || fail 'cmdline.txt non trovato.'
  local original="$dir/cmdline.txt.smart-dmx-originale"
  local -a current before=() result=()
  read_args current "$dir/cmdline.txt" || fail 'cmdline.txt vuoto o illeggibile: nessuna modifica fatta.'
  if [[ -f "$original" ]]; then read_args before "$original" || before=(); fi
  local arg kept=() base=()
  # Se nel frattempo nessun altro parametro è cambiato, si rimette l'originale tale e quale.
  for arg in "${current[@]}"; do replaced_arg "$arg" || kept+=("$arg"); done
  for arg in "${before[@]}"; do replaced_arg "$arg" || base+=("$arg"); done
  if [[ ${#before[@]} -gt 0 && "${kept[*]}" == "${base[*]}" ]]; then
    write_cmdline "$dir" "${before[*]}"
    current=()
  fi
  for arg in "${current[@]}"; do
    if in_list "$arg" "${silent_args[@]}" && ! in_list "$arg" "${before[@]}"; then continue; fi
    result+=("$arg")
  done
  if [[ ${#current[@]} -gt 0 ]]; then
    for arg in "${before[@]}"; do
      if replaced_arg "$arg" && ! in_list "$arg" "${result[@]}"; then result+=("$arg"); fi
    done
    write_cmdline "$dir" "${result[*]}"
  fi
  if [[ -f "$dir/config.txt" ]]; then
    sed -i "/^$marker_start\$/,/^$marker_end\$/d" "$dir/config.txt"
    sync
  fi
  say 'Boot normale ripristinato: al prossimo riavvio tornano le scritte di avvio.'
}

setup_user() {
  if ! getent group "$kiosk_user" >/dev/null; then groupadd --system "$kiosk_user"; fi
  if ! id "$kiosk_user" >/dev/null 2>&1; then
    useradd --system --gid "$kiosk_user" --home-dir "/var/lib/$kiosk_user" --shell /usr/sbin/nologin "$kiosk_user"
  fi
  local group
  for group in video render input; do
    if getent group "$group" >/dev/null; then usermod -aG "$group" "$kiosk_user"; fi
  done
  install -d -m 700 -o "$kiosk_user" -g "$kiosk_user" "/var/lib/$kiosk_user"
}
setup_token() {
  install -d -m 755 "$etc_dir"
  if [[ -s "$token_file" ]]; then return; fi
  local tmp
  tmp="$(mktemp "$etc_dir/.kiosk-token.XXXXXX")"
  head -c 24 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n' > "$tmp"
  printf '\n' >> "$tmp"
  # Lo legge il controller (proprietario) e il browser del kiosk (gruppo), nessun altro.
  chown "smart-dmx:$kiosk_user" "$tmp"
  chmod 440 "$tmp"
  mv -f -- "$tmp" "$token_file"
}
setup_plymouth() {
  if ! command -v plymouth-set-default-theme >/dev/null; then
    say 'Plymouth non disponibile: niente logo durante il boot (il kiosk funziona lo stesso).'
    return
  fi
  plymouth-set-default-theme smart-dmx
  if command -v update-initramfs >/dev/null; then
    say 'Aggiorno initramfs per il logo di avvio (può richiedere un minuto)…'
    update-initramfs -u -k all >/dev/null || say 'initramfs non aggiornato: il logo comparirà un po’ più tardi nel boot.'
  fi
}
install_all() {
  if systemctl is-enabled -q display-manager.service 2>/dev/null && [[ "${1:-}" != --forza ]]; then
    fail 'Sul Pi è attivo un desktop grafico: il kiosk serve su Raspberry Pi OS Lite. Usa "installa --forza" per procedere comunque.'
  fi
  systemctl cat smart-dmx.service >/dev/null 2>&1 || fail 'Installa prima DEA SMART DMX.'
  export DEBIAN_FRONTEND=noninteractive
  say 'Installo cage e Chromium (serve Internet)…'
  apt-get update
  local browser_pkg=chromium
  if ! apt-cache show chromium >/dev/null 2>&1; then browser_pkg=chromium-browser; fi
  apt-get install -y --no-install-recommends cage fonts-dejavu-core
  apt-get install -y "$browser_pkg"
  apt-get install -y --no-install-recommends plymouth plymouth-label ||
    say 'Plymouth non installato: niente logo durante il boot.'
  setup_user
  setup_token
  systemctl daemon-reload
  systemctl enable "$unit"
  # Logo e boot silenzioso sono estetica: un loro errore non deve lasciare il kiosk spento.
  setup_plymouth || say 'Logo di avvio non configurato.'
  ( silent_on ) || say 'Boot silenzioso non attivato: il kiosk parte lo stesso. Riprova con "smart-dmx-kiosk boot-silenzioso on".'
  rm -f -- "$run_dir/fermato"
  say 'Kiosk installato e attivo.'
  if monitor_connected; then
    systemctl reset-failed "$unit" 2>/dev/null || true
    systemctl start "$unit"
    say 'Monitor rilevato: interfaccia aperta.'
  else
    say 'Nessun monitor rilevato: il kiosk partirà quando ne colleghi uno o al prossimo boot.'
  fi
  say 'Riavvia il Pi (sudo reboot) per vedere il boot silenzioso.'
}
remove_all() {
  systemctl disable --now "$unit" 2>/dev/null || true
  rm -f -- "$token_file"
  if boot_dir >/dev/null; then silent_off; fi
  systemctl start getty@tty1.service 2>/dev/null || true
  say 'Kiosk disattivato. Chromium e cage restano installati; il controller non è stato toccato.'
}
start_kiosk() {
  need_installed
  install -d -m 755 "$run_dir"
  rm -f -- "$run_dir/fermato"
  if [[ "${1:-}" == --forza ]]; then
    touch "$run_dir/forza"
  elif ! monitor_connected; then
    fail 'Nessun monitor rilevato. Controlla il cavo o usa "smart-dmx-kiosk avvia --forza".'
  fi
  setup_token
  systemctl reset-failed "$unit" 2>/dev/null || true
  systemctl start "$unit"
  sleep 1
  if systemctl is-active -q "$unit"; then
    switch_vt "$kiosk_vt"
    say 'Interfaccia aperta sul monitor.'
  else
    fail 'Il kiosk non è partito: vedi journalctl -u smart-dmx-kiosk -n 50'
  fi
}
stop_kiosk() {
  install -d -m 755 "$run_dir"
  # Resta fermo anche se ricolleghi il monitor, fino a "avvia" o al prossimo riavvio.
  touch "$run_dir/fermato"
  rm -f -- "$run_dir/forza"
  systemctl stop "$unit"
  systemctl start getty@tty1.service 2>/dev/null || true
  switch_vt 1
  say 'Interfaccia chiusa: sul monitor c’è il login del terminale. Le luci non sono state toccate.'
}
hotplug() {
  # Attende che il collegamento si stabilizzi (i monitor mandano più eventi in fila).
  sleep 2
  [[ -e "$run_dir/fermato" ]] && exit 0
  systemctl is-enabled -q "$unit" 2>/dev/null || exit 0
  monitor_connected || exit 0
  systemctl is-active -q "$unit" && exit 0
  installed || exit 0
  systemctl reset-failed "$unit" 2>/dev/null || true
  systemctl start "$unit"
}
show_state() {
  local active enabled
  active="$(systemctl is-active "$unit" 2>/dev/null || true)"
  enabled="$(systemctl is-enabled "$unit" 2>/dev/null || true)"
  say "Kiosk installato:   $(installed && say sì || say no)"
  say "Interfaccia:        ${active:-sconosciuto}"
  say "Avvio automatico:   $([[ "$enabled" == enabled ]] && say sì || say no)"
  say "Fermato a mano:     $([[ -e "$run_dir/fermato" ]] && say sì || say no)"
  say "Monitor collegati:  $(monitor_names)"
  say "Boot silenzioso:    $(silent_state)"
  say "Controller luci:    $(systemctl is-active smart-dmx.service 2>/dev/null || true)"
  if [[ "$active" == active ]]; then
    local memory
    memory="$(systemctl show -p MemoryCurrent --value "$unit" 2>/dev/null || true)"
    if [[ "$memory" =~ ^[0-9]+$ ]]; then say "Memoria browser:    $((memory / 1048576)) MB"; fi
  fi
}

command="${1:-}"
[[ $# -gt 0 ]] && shift
case "$command" in
  monitor) monitor_connected ;;
  avvia|start) as_root avvia "$@"; start_kiosk "$@" ;;
  ferma|stop) as_root ferma "$@"; stop_kiosk ;;
  riavvia|restart) as_root riavvia "$@"; need_installed; rm -f -- "$run_dir/fermato"; systemctl reset-failed "$unit" 2>/dev/null || true; systemctl restart "$unit" ;;
  terminale) as_root terminale "$@"; switch_vt "$term_vt"; say 'Terminale su tty2. Per tornare: Ctrl+Alt+F7 oppure smart-dmx-kiosk schermo.' ;;
  schermo) as_root schermo "$@"; if systemctl is-active -q "$unit"; then switch_vt "$kiosk_vt"; else start_kiosk "$@"; fi ;;
  stato|status) show_state ;;
  auto)
    as_root auto "$@"
    case "${1:-}" in
      on) need_installed; systemctl enable "$unit"; say 'Avvio automatico attivo (al boot e quando colleghi un monitor).' ;;
      off) systemctl disable "$unit"; say 'Avvio automatico spento. Usa "smart-dmx-kiosk avvia" quando serve.' ;;
      *) fail 'Uso: smart-dmx-kiosk auto on|off' ;;
    esac ;;
  boot-silenzioso)
    as_root boot-silenzioso "$@"
    case "${1:-}" in on) silent_on ;; off) silent_off ;; *) fail 'Uso: smart-dmx-kiosk boot-silenzioso on|off' ;; esac ;;
  hotplug) as_root hotplug; hotplug ;;
  installa|install) as_root installa "$@"; install_all "$@" ;;
  rimuovi|remove) as_root rimuovi; remove_all ;;
  ''|-h|--help|aiuto) usage ;;
  *) usage >&2; exit 2 ;;
esac
