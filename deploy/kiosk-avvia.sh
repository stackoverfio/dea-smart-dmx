#!/usr/bin/env bash
# Avvia lo schermo locale: compositor cage + Chromium a tutto schermo sulla pagina di caricamento.
# Gira come utente smart-dmx-kiosk, lanciato da smart-dmx-kiosk.service.
set -euo pipefail
KIOSK_PORTA=8080
KIOSK_SCALA=''
KIOSK_OPZIONI=''
# Personalizzazioni facoltative (porta, scala dello schermo, opzioni extra di Chromium).
if [[ -r /etc/smart-dmx/kiosk.env ]]; then source /etc/smart-dmx/kiosk.env; fi
[[ "$KIOSK_PORTA" =~ ^[0-9]{2,5}$ ]] || KIOSK_PORTA=8080
# Interfaccia di Chromium in italiano come la pagina: altrimenti propone di tradurla.
export LANGUAGE=it
browser=''
for candidate in /usr/bin/chromium /usr/bin/chromium-browser; do
  if [[ -x "$candidate" ]]; then browser="$candidate"; break; fi
done
if [[ -z "$browser" || ! -x /usr/bin/cage ]]; then
  echo 'Chromium o cage mancanti: eseguire sudo smart-dmx-kiosk installa.' >&2
  exit 1
fi
token="$(cat /etc/smart-dmx/kiosk-token 2>/dev/null || true)"
token="${token//[^A-Za-z0-9_-]/}"
base="http://127.0.0.1:$KIOSK_PORTA"
target="$base/"
if [[ ${#token} -ge 16 ]]; then target="$base/kiosk?t=$token"; fi
# La pagina generata contiene il token: resta nella cartella privata della sessione.
runtime="${XDG_RUNTIME_DIR:-}"
if [[ -z "$runtime" || ! -d "$runtime" ]]; then runtime="$(mktemp -d)"; fi
splash="$runtime/smart-dmx-avvio.html"
umask 077
sed -e "s|@TARGET@|$target|g" -e "s|@PROBE@|$base/icon-192.png|g" \
  /usr/local/lib/smart-dmx-kiosk/splash.html > "$splash"
profile="$HOME/chromium"
mkdir -p "$profile/Default"
# Dopo uno spegnimento brusco Chromium proporrebbe di "ripristinare le pagine": lo segniamo chiuso bene.
prefs="$profile/Default/Preferences"
if [[ -f "$prefs" ]]; then
  sed -i -e 's/"exit_type":"[A-Za-z]*"/"exit_type":"Normal"/' -e 's/"exited_cleanly":false/"exited_cleanly":true/' "$prefs" || true
fi
flags=(--kiosk --ozone-platform=wayland --user-data-dir="$profile" --lang=it --no-first-run
  --noerrdialogs --disable-infobars --disable-session-crashed-bubble --disable-translate
  --disable-features=Translate,TranslateUI,MediaRouter,DialMediaRouteProvider,HardwareMediaKeyHandling,GlobalMediaControls
  --overscroll-history-navigation=0 --disable-pinch --password-store=basic
  --check-for-update-interval=31536000 --disable-component-update --renderer-process-limit=2
  --disk-cache-size=33554432)
if [[ "$KIOSK_SCALA" =~ ^[0-9]+([.][0-9]+)?$ ]]; then flags+=(--force-device-scale-factor="$KIOSK_SCALA"); fi
if [[ -n "$KIOSK_OPZIONI" ]]; then read -r -a extra <<< "$KIOSK_OPZIONI"; flags+=("${extra[@]}"); fi
# -d: niente bordi finestra. -s: consente Ctrl+Alt+F1..F6 per passare a un terminale.
exec /usr/bin/cage -d -s -- "$browser" "${flags[@]}" "file://$splash"
