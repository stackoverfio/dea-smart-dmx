#!/bin/bash
set -euo pipefail
file=$(realpath "${1:?package.deb}")
here=$(cd "$(dirname "$0")" && pwd)
(cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256")
[[ $(dpkg-deb -f "$file" Architecture) = amd64 ]]
dpkg-deb -f "$file" Depends | grep -qw alsa-utils
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
dpkg-deb -R "$file" "$tmp"
cd "$tmp"
for script in DEBIAN/{preinst,postinst,prerm,postrm} usr/bin/dea-smart-dmx; do sh -n "$script"; done
bash -n usr/sbin/dea-smart-dmx-rete
usr/lib/dea-smart-dmx/node --check usr/lib/dea-smart-dmx/server/install-ota.mjs
grep -qx 'SocketMode=0660' usr/lib/systemd/system/dea-smart-dmx-ota.socket
grep -qx 'Environment=DMX_DEB_REVISION=4' usr/lib/systemd/system/dea-smart-dmx.service
grep -qx 'SupplementaryGroups=audio' usr/lib/systemd/system/dea-smart-dmx.service
test -x usr/lib/dea-smart-dmx/midi-xz.py
python3 -I usr/lib/dea-smart-dmx/rete.py --help >/dev/null
python3 -I "$here/test-rete.py" "$tmp/usr/lib/dea-smart-dmx"
bash -n usr/sbin/dea-smart-dmx-kiosk
bash -n usr/lib/dea-smart-dmx/kiosk-avvia
test -x usr/sbin/dea-smart-dmx-kiosk
test -x usr/lib/dea-smart-dmx/kiosk-avvia
test -f etc/pam.d/dea-smart-dmx-kiosk
test ! -e etc/dea-smart-dmx/kiosk-token
grep -qx 'Environment=DMX_KIOSK_TOKEN=/etc/dea-smart-dmx/kiosk-token' usr/lib/systemd/system/dea-smart-dmx.service
grep -qx 'RuntimeDirectory=dea-smart-dmx-power' usr/lib/systemd/system/dea-smart-dmx.service
grep -qx 'PathExists=/run/dea-smart-dmx-power/terminal' usr/lib/systemd/system/dea-smart-dmx-terminal.path
grep -qx 'User=dea-smart-dmx-kiosk' usr/lib/systemd/system/dea-smart-dmx-kiosk.service
grep -qx 'ExecStart=/usr/lib/dea-smart-dmx/kiosk-avvia' usr/lib/systemd/system/dea-smart-dmx-kiosk.service
grep -q 'file:///usr/lib/dea-smart-dmx/public/icon.svg' usr/lib/dea-smart-dmx/splash.html
grep -q 'dea-smart-dmx-kiosk-hotplug.service' usr/lib/udev/rules.d/90-dea-smart-dmx-kiosk.rules
bash -n usr/lib/dea-smart-dmx/network-wizard.sh
grep -q 'Scheda .* non gestita' usr/lib/dea-smart-dmx/network-wizard.sh
grep -q "'pi','Hardware'" usr/lib/dea-smart-dmx/public/app.mjs
for page in app host-view settings-actions; do
    usr/lib/dea-smart-dmx/node --check "usr/lib/dea-smart-dmx/public/$page.mjs"
done
usr/sbin/smart-dmx-wifi --help >/dev/null
usr/lib/dea-smart-dmx/midi-xz.py --help >/dev/null
grep -qx 'DMX_HOST=127.0.0.1' etc/default/dea-smart-dmx
grep -q 'DMX_DATA=/var/lib/dea-smart-dmx' usr/lib/systemd/system/dea-smart-dmx.service
! grep -q 'update-network.sh' usr/lib/dea-smart-dmx/network-wizard.sh || exit 1
for f in usr/lib/systemd/system/*; do
    sed -i "s|=/usr/lib/dea-smart-dmx|=$tmp/usr/lib/dea-smart-dmx|g;s|=/usr/sbin/|=$tmp/usr/sbin/|g" "$f"
done
systemd-analyze verify "$tmp"/usr/lib/systemd/system/*
cd usr/lib/dea-smart-dmx
python3 - <<'PY'
import socket, subprocess, pathlib
# Exercise fd 0 as supplied by systemd, with an isolated installed-version stub.
helper = pathlib.Path('server/install-ota.mjs').read_text()
test = pathlib.Path('server/test-socket.mjs')
test.write_text('\n'.join("const current=()=> 'debian-v0.6.1-beta.1-r4'" if line.startswith('const current=') else line for line in helper.splitlines()))
client, server = socket.socketpair()
with client, server:
    client.settimeout(8)
    with subprocess.Popen(['./node',str(test)],stdin=server,stderr=subprocess.PIPE) as proc:
        client.sendall(b'{"tag":"debian-v0.6.1-beta.1-r5","signature":"bad"}\n')
        assert b'Installazione Debian non riuscita' in client.recv(4096)
        assert proc.wait(timeout=8) == 1
        assert b'Firma o versione' in proc.stderr.read()
print('Socket Debian: firma non valida respinta prima del download')
PY
./node "$here/smoke.mjs"
