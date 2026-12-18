#!/bin/bash
# Build from a trusted git archive of the release, never from a running installation.
set -euo pipefail
umask 022
here=$(cd "$(dirname "$0")" && pwd)
source_tar=$(realpath "${1:?git archive .tar}")
runtime=$(realpath "${2:?node-v24.24.0-linux-x64.tar.xz}")
out=$(realpath -m "${3:-dist}")
mkdir -p "$out"
[[ $(dpkg --print-architecture) = amd64 ]]
echo "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17  $runtime" | sha256sum -c -
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cd "$tmp"
tar xf "$source_tar" package.json server public deploy LICENSE
tar xJf "$runtime" node-v24.24.0-linux-x64/{bin/node,LICENSE}
app=root/usr/lib/dea-smart-dmx
units=root/usr/lib/systemd/system
docs=root/usr/share/doc/dea-smart-dmx
mkdir -p "$app" "$units" "$docs" root/DEBIAN root/usr/{bin,sbin}
install -m755 node-v24.24.0-linux-x64/bin/node "$app/node"
"$app/node" -e 'require("node:sqlite");if(process.arch!=="x64")process.exit(1)'
version=$("$app/node" -p 'require("./package.json").version')
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-beta\.[0-9]+)?$ ]]
revision=4
debversion="${version/-beta./~beta.}-$revision"
install -m644 "$here"/dea-smart-dmx-ota{.socket,@.service} "$units/"
cp -R server public package.json "$app/"
sed -i "s/'pi','Raspberry Pi'/'pi','Hardware'/;s/del Raspberry Pi/del PC/g;s/il Raspberry Pi/il PC/g" "$app/public/app.mjs"
sed -i 's|<h1>Raspberry Pi</h1>|<h1>Hardware</h1>|;s/Stato Raspberry Pi/Stato hardware/g;s/stato Raspberry Pi/stato hardware/g' "$app/public/host-view.mjs"
sed -i 's/smart-dmx-kiosk schermo/sudo dea-smart-dmx-kiosk avvia/g;s/terminale del Raspberry Pi/terminale del PC/g' "$app/public/settings-actions.mjs"
find "$app/server" "$app/public" -type f -exec chmod 644 {} +
find "$app/server" "$app/public" -type d -exec chmod 755 {} +
chmod 644 "$app/package.json"
cat LICENSE node-v24.24.0-linux-x64/LICENSE > "$docs/copyright"
install -m644 "$here/../../DEBIAN.md" "$docs/"
install -Dm644 public/icon-512.png root/usr/share/icons/hicolor/512x512/apps/dea-smart-dmx.png
install -Dm644 "$here/dea-smart-dmx.desktop" root/usr/share/applications/dea-smart-dmx.desktop
install -m755 "$here/dea-smart-dmx" root/usr/bin/
install -m755 "$here/dea-smart-dmx-rete" root/usr/sbin/
install -m644 "$here/rete.py" "$app/"
install -m755 "$here/dea-smart-dmx-kiosk" root/usr/sbin/
# Reuse the Wayland session and ready screen, without the Pi firmware/boot installer.
install -Dm644 deploy/smart-dmx-kiosk.pam root/etc/pam.d/dea-smart-dmx-kiosk
mkdir -p root/usr/lib/udev/rules.d
sed 's/smart-dmx-kiosk/dea-smart-dmx-kiosk/g' deploy/smart-dmx-kiosk.rules > root/usr/lib/udev/rules.d/90-dea-smart-dmx-kiosk.rules
sed 's|/opt/smart-dmx/|/usr/lib/dea-smart-dmx/|g' deploy/kiosk-splash.html > "$app/splash.html"
sed -e 's|/usr/local/lib/smart-dmx-kiosk/|/usr/lib/dea-smart-dmx/|g' \
    -e 's|/etc/smart-dmx/|/etc/dea-smart-dmx/|g;s/sudo smart-dmx-kiosk/sudo dea-smart-dmx-kiosk/' \
    -e 's/--kiosk --ozone/--kiosk --no-default-browser-check --ozone/' \
    deploy/kiosk-avvia.sh > "$app/kiosk-avvia"
chmod 755 "$app/kiosk-avvia"
for file in deploy/smart-dmx-{kiosk.service,kiosk-hotplug.service,terminal.path,terminal.service}; do
    sed -e 's/smart-dmx/dea-smart-dmx/g' \
        -e 's|/usr/local/lib/dea-smart-dmx-kiosk/avvia|/usr/lib/dea-smart-dmx/kiosk-avvia|g' \
        -e 's|/usr/local/bin/dea-smart-dmx-kiosk|/usr/sbin/dea-smart-dmx-kiosk|g' \
        -e 's/Raspberry Pi/PC/g;s/del Pi/del PC/g' \
        -e '/^ConditionPathExists=\/dev\/tty0/a ConditionPathExists=/etc/dea-smart-dmx/kiosk-token\nConditionPathExists=!/run/dea-smart-dmx-kiosk.paused' \
        "$file" > "$units/dea-${file##*/}"
done
install -m755 deploy/midi-xz.py "$app/"
sed -i 's|/usr/local/bin/smart-dmx-midi-xz|/usr/lib/dea-smart-dmx/midi-xz.py|' "$app/server/pioneer-midi.mjs"
install -m644 deploy/{network-plan.mjs,djlink-capture.py} "$app/"
install -m755 deploy/djlink-prepare.sh root/usr/sbin/smart-dmx-prepara-djlink
sed 's|/usr/local/sbin/|/usr/sbin/|g' deploy/dual-wifi.py > root/usr/sbin/smart-dmx-wifi
chmod 755 root/usr/sbin/smart-dmx-wifi
# The separate Pi update network is not used by apt on PC.
sed -e '/^prompt .*client DHCP/,/^esac$/c update_dhcp=no' \
    -e '/Nome interfaccia non valido/a\  [[ "$(nmcli -g GENERAL.STATE device show "$iface")" != "10 "* ]] || fail "Scheda $iface non gestita. Controlla sudo dea-smart-dmx-rete stato."' \
    -e '/^update_network=/,$d' -e 's/Raspberry Pi OS/Debian/g;s/del Pi/del PC/g' \
    deploy/network-wizard.sh > "$app/network-wizard.sh"
for file in deploy/smart-dmx-djlink{.socket,@.service,-prepare@.service}; do
    sed -E 's|/opt/smart-dmx/deploy/|/usr/lib/dea-smart-dmx/|g;s|/usr/local/sbin/|/usr/sbin/|g;s/^((Socket)?(User|Group))=smart-dmx$/\1=dea-smart-dmx/' "$file" > "$units/${file##*/}"
done
sed -e 's|/etc/smart-dmx/kiosk-token|/etc/dea-smart-dmx/kiosk-token|;s/^RuntimeDirectory=smart-dmx-power$/RuntimeDirectory=dea-smart-dmx-power/' \
    -e 's|/opt/smart-dmx|/usr/lib/dea-smart-dmx|g;s|@NODE@|/usr/lib/dea-smart-dmx/node|g' \
    -e 's|/var/lib/smart-dmx|/var/lib/dea-smart-dmx|;s/=smart-dmx$/=dea-smart-dmx/' \
    -e 's/DMX_HOST=0.0.0.0/DMX_HOST=127.0.0.1/; /Environment=DMX_HOST/a EnvironmentFile=-/etc/default/dea-smart-dmx' \
    deploy/smart-dmx.service > "$units/dea-smart-dmx.service"
sed -i "/^Environment=DMX_PORT=/a Environment=DMX_DEB_REVISION=$revision" "$units/dea-smart-dmx.service"
mkdir -p root/etc/default
echo 'DMX_HOST=127.0.0.1' > root/etc/default/dea-smart-dmx
printf '%s\n' /etc/default/dea-smart-dmx /etc/pam.d/dea-smart-dmx-kiosk > root/DEBIAN/conffiles
for script in postinst preinst prerm postrm; do
    tr -d '\r' < "$here/$script" > "root/DEBIAN/$script"
    chmod 755 "root/DEBIAN/$script"
    sh -n "root/DEBIAN/$script"
done
bash -n "$app/network-wizard.sh"
bash -n "$app/kiosk-avvia"
bash -n root/usr/sbin/dea-smart-dmx-kiosk
grep -q 'SocketUser=dea-smart-dmx' "$units/smart-dmx-djlink.socket"
grep -q 'StateDirectory=dea-smart-dmx' "$units/dea-smart-dmx.service"
grep -q 'usr/lib/dea-smart-dmx/midi-xz.py' "$app/server/pioneer-midi.mjs"
cat > root/DEBIAN/control <<EOF
Package: dea-smart-dmx
Version: $debversion
Architecture: amd64
Maintainer: stackoverfio <stackoverfio@users.noreply.github.com>
Section: sound
Priority: optional
Installed-Size: $(du -sk root/usr | cut -f1)
Depends: libc6 (>= 2.36), libstdc++6, libgcc-s1, adduser, systemd-sysv, init-system-helpers, python3, iproute2, alsa-utils
Suggests: chromium, chromium-sandbox, cage, kbd, libpam-systemd, dbus-user-session, fonts-dejavu-core, libgl1-mesa-dri, xdg-utils, network-manager, dnsmasq-base, nftables, iw, ethtool, wireless-regdb, firmware-realtek, wpasupplicant
Homepage: https://github.com/stackoverfio/dea-smart-dmx
Description: DEA SMART DMX controller for Art-Net lighting
 Local web interface, standalone lighting engine and bundled Node.js 24.
EOF
file="dea-smart-dmx_${debversion}_amd64.deb"
dpkg-deb --root-owner-group -Zxz -z3 --build root "$out/$file"
cd "$out"
sha256sum "$file" > "$file.sha256"
