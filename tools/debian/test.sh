#!/bin/bash
set -euo pipefail
file=$(realpath "${1:?package.deb}")
here=$(cd "$(dirname "$0")" && pwd)
(cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256")
[[ $(dpkg-deb -f "$file" Architecture) = amd64 ]]
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
dpkg-deb -R "$file" "$tmp"
cd "$tmp"
for script in DEBIAN/{preinst,postinst,prerm,postrm} usr/bin/dea-smart-dmx; do sh -n "$script"; done
bash -n usr/sbin/dea-smart-dmx-rete
bash -n usr/lib/dea-smart-dmx/network-wizard.sh
usr/sbin/smart-dmx-wifi --help >/dev/null
usr/lib/dea-smart-dmx/midi-xz.py --help >/dev/null
grep -qx 'DMX_HOST=127.0.0.1' etc/default/dea-smart-dmx
grep -q 'DMX_DATA=/var/lib/dea-smart-dmx' usr/lib/systemd/system/dea-smart-dmx.service
! grep -q 'update-network.sh' usr/lib/dea-smart-dmx/network-wizard.sh || exit 1
for f in usr/lib/systemd/system/*; do
    sed -i "s|=/usr/lib/dea-smart-dmx|=$tmp/usr/lib/dea-smart-dmx|g;s|=/usr/sbin/smart-dmx-|=$tmp/usr/sbin/smart-dmx-|g" "$f"
done
systemd-analyze verify "$tmp"/usr/lib/systemd/system/*
cd usr/lib/dea-smart-dmx
./node "$here/smoke.mjs"
