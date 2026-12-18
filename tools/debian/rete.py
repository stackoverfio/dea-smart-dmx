#!/usr/bin/python3 -I
"""Rete Debian dedicata. Ethernet rimane sotto il gestore originale."""
import argparse
import getpass
import ipaddress
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
import uuid

os.environ.update(PATH='/usr/sbin:/usr/bin:/sbin:/bin', LC_ALL='C')
APP = Path('/usr/lib/dea-smart-dmx')
BASE = Path('/etc/dea-smart-dmx')
STATE = BASE/'rete.json'
RULES = BASE/'rete.nft'
ENV = BASE/'rete.env'
NM = Path('/etc/NetworkManager/system-connections')
UNIT = Path('/etc/systemd/system')
GUARD = UNIT/'dea-rete-wifi.service'
WIRE = UNIT/'dea-rete-ethernet.service'
DROP = UNIT/'dea-smart-dmx.service.d/rete.conf'
MOTOR = 'dea-smart-dmx.service'
NET = Path('/sys/class/net')
PACKAGES = 'network-manager dnsmasq-base nftables iw ethtool wpasupplicant wireless-regdb firmware-realtek'.split()
LOW, HIGH = '192.168.50.1/24', '192.168.51.1/24'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def run(*args, check=True, data=None):
    return subprocess.run(args, text=True, input=data, stdout=subprocess.PIPE,
                          check=check).stdout.rstrip('\n')


def save(path, text, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', dir=path.parent, delete=False) as f:
        f.write(text)
    os.chmod(f.name, mode)
    os.replace(f.name, path)


def ask(label, default):
    return input(f'{label} [{default}] ').strip() or default


def yes(label):
    return ask(label+' (s/n)', 'n').lower() in ('s', 'si', 'sì')


def dependencies():
    packages = run('dpkg-query', '-W', '-f=${Package} ${db:Status-Status}\\n').splitlines()
    missing = [p for p in PACKAGES if p+' installed' not in packages]
    if missing:
        print('Pacchetti necessari:', ', '.join(missing))
        require(yes('Installarli da APT?'), 'Installazione annullata.')
        subprocess.run(['apt-get', 'update'], check=True)
        subprocess.run(['apt-get', 'install', '--no-install-recommends', *missing], check=True)
    run('systemctl', 'enable', '--now', 'NetworkManager.service')
    # Riprova solo la TP-Link senza driver dopo l'installazione del firmware.
    for path in Path('/sys/bus/usb/devices').glob('*/idVendor'):
        usb = path.parent
        if path.read_text().strip() == '2357' and (usb/'idProduct').read_text().strip() == '0138':
            for port in usb.parent.glob(usb.name+':*'):
                if not (port/'driver').exists():
                    Path('/sys/bus/usb/drivers_probe').write_text(port.name)
    run('udevadm', 'settle', '--timeout=15')


def devices():
    lists = {'eth': [], 'low': [], 'usb': []}
    for dev in sorted(NET.iterdir()):
        if not (dev/'device').exists() or (dev/'type').read_text().strip() != '1':
            continue
        if (dev/'phy80211').exists():
            usb = any(p.name.startswith('usb') for p in (dev/'device').resolve().parents)
            lists['usb' if usb else 'low'].append(dev.name)
        else:
            lists['eth'].append(dev.name)
    return lists


def select(label, options):
    require(options, 'Nessuna scheda per '+label+'. Controlla firmware e collegamento.')
    opt = options[0] if len(options) == 1 else ask(label+' '+', '.join(options), options[0])
    require(opt in options and re.fullmatch('[a-zA-Z0-9_.-]{1,15}', opt), 'Scheda non valida.')
    return opt


def radio(dev, high):
    phy = (NET/dev/'phy80211').resolve().name
    info = run('iw', 'phy', phy, 'info')
    require(re.search(r'^\s*\* AP\s*$', info, re.M), dev+' non supporta la modalità AP.')
    channel = 36 if high else 6
    row = next((s for s in info.splitlines() if f' MHz [{channel}]' in s), '')
    require(row and not any(k in row.lower() for k in ('no ir', 'disabled', 'radar')),
            f'Canale {channel} non disponibile su {dev}. Verifica paese e driver.')
    require(run('nmcli', '-g', 'GENERAL.STATE', 'dev', 'show', dev).startswith('30 '),
            dev+' occupata o non gestita. Nessuna connessione esistente sarà sostituita.')
    mac = run('ethtool', '-P', dev).split()[-1].lower()
    require(re.fullmatch('([0-9a-f]{2}:){5}[0-9a-f]{2}', mac) and mac != '00:00:00:00:00:00',
            'MAC permanente non disponibile.')
    return dict(dev=dev, mac=mac, uid=str(uuid.uuid4()))


def validate(cfg, routes):
    name = cfg['name']
    require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9 _.-]{0,27}', name) and not name.endswith(' '),
            'Usa 1–28 lettere ASCII, cifre, spazi, punti, trattini o underscore.')
    wire = ipaddress.IPv4Interface(cfg['wire'])
    require(str(wire) == cfg['wire'] and 8 <= wire.network.prefixlen <= 30, 'Prefisso Ethernet non valido.')
    networks = [wire.network, ipaddress.ip_network(LOW, strict=False), ipaddress.ip_network(HIGH, strict=False)]
    require(not any(networks[0].overlaps(n) for n in networks[1:]), 'Art-Net si sovrappone al Wi-Fi.')
    for route in routes:
        dst = route.get('dst', 'default')
        if dst != 'default':
            require(not any(n.overlaps(ipaddress.ip_network(dst, strict=False)) for n in networks),
                    'Rete già in uso: '+dst)
    result = run(APP/'node', APP/'network-plan.mjs', 'validate', LOW, cfg['wire'], cfg['node'])
    cfg['broadcast'] = result.split()[1]


def profile(cfg, high, password):
    r = cfg['usb' if high else 'low']
    name = ('' if high else 'low_') + cfg['name']
    psk = password.replace('\\', '\\\\').replace(' ', '\\s')
    return f"""[connection]
id={name}
uuid={r['uid']}
type=wifi
interface-name={r['dev']}
autoconnect=false
autoconnect-priority=999
autoconnect-retries=0
[wifi]
mac-address={r['mac']}
mode=ap
band={'a' if high else 'bg'}
channel={36 if high else 6}
powersave=2
ssid={name}
[wifi-security]
key-mgmt=wpa-psk
proto=rsn;
pairwise=ccmp;
group=ccmp;
wps-method=1
psk={psk}
[ipv4]
method=shared
address1={HIGH if high else LOW}
never-default=true
[ipv6]
method=disabled
"""


def rules(cfg):
    names = ', '.join('"'+cfg[k]['dev']+'"' for k in ('low', 'usb') if cfg.get(k))
    return f"""add table inet dea_hotspots
delete table inet dea_hotspots
table inet dea_hotspots {{
 chain forward {{
  type filter hook forward priority -10; policy accept;
  iifname {{ {names} }} drop
  oifname {{ {names} }} drop
 }}
 chain input {{
  type filter hook input priority -10; policy accept;
  iifname {{ {names} }} udp dport 6454 drop
  iifname != {{ "lo", {names} }} tcp dport 8080 drop
 }}
}}
"""


def units(cfg):
    return {
        GUARD: f"""[Unit]
Description=DEA hotspot isolation
After=nftables.service systemd-modules-load.service
Before=NetworkManager.service
[Service]
Type=oneshot
ExecStart=/usr/sbin/nft -f {RULES}
ExecStart=/usr/sbin/modprobe cfg80211
ExecStart=/usr/sbin/iw reg set {cfg['country']}
RemainAfterExit=yes
[Install]
WantedBy=multi-user.target
""",
        WIRE: f"""[Unit]
Description=DEA Art-Net secondary address
After=network.target
[Service]
Type=oneshot
ExecStart=/usr/sbin/ip address replace {cfg['wire']} brd + dev {cfg['eth']}
RemainAfterExit=yes
[Install]
WantedBy=multi-user.target
""",
        DROP: f"""[Unit]
Requires={GUARD.name}
After={GUARD.name} {WIRE.name}
[Service]
EnvironmentFile={ENV}
"""}


def file_for(r):
    return NM/('dea-'+r['uid']+'.nmconnection')


def activate(cfg, high, password):
    r = cfg['usb' if high else 'low']
    path = file_for(r)
    save(path, profile(cfg, high, password))
    run('nmcli', 'connection', 'load', path)
    run('nmcli', '--wait', '35', 'connection', 'up', 'uuid', r['uid'], 'ifname', r['dev'])
    expected = HIGH if high else LOW
    require(expected in run('nmcli', '-g', 'IP4.ADDRESS', 'device', 'show', r['dev']).splitlines(),
            'Indirizzo hotspot non assegnato.')
    run('nmcli', 'connection', 'modify', 'uuid', r['uid'], 'connection.autoconnect', 'yes')


def forget(r):
    if r:
        if r['uid'] in run('nmcli', '-g', 'UUID', 'connection', 'show').splitlines():
            run('nmcli', 'connection', 'delete', 'uuid', r['uid'])
        file_for(r).unlink(missing_ok=True)


def keep_low(cfg):
    """Se la USB sparisce durante il primo avvio, conserva la radio interna."""
    forget(cfg['usb'])
    del cfg['usb']
    save(RULES, rules(cfg), 0o644)
    run('nft', '-f', RULES)
    save(STATE, json.dumps(cfg))
    print('Solo 2,4 GHz. Riprova con sudo dea-smart-dmx-rete --usb.')


def undo(cfg):
    # Ripristina il bind del controller prima di rimuovere la protezione.
    if DROP.exists():
        DROP.unlink()
        run('systemctl', 'daemon-reload')
        run('systemctl', 'restart', MOTOR)
    forget(cfg.get('usb'))
    forget(cfg['low'])
    for path in (WIRE, GUARD):
        if path.exists():
            run('systemctl', 'disable', '--now', path.name, check=False)
            path.unlink()
    run('ip', 'address', 'del', cfg['wire'], 'dev', cfg['eth'], check=False)
    run('nft', 'delete', 'table', 'inet', 'dea_hotspots', check=False)
    run('systemctl', 'daemon-reload')
    for path in (RULES, ENV, STATE):
        path.unlink(missing_ok=True)


def configure(cfg, password):
    run('nft', '-c', '-f', '-', data=rules(cfg))
    require('table inet dea_hotspots' not in run('nft', 'list', 'tables').splitlines(),
            'Tabella firewall già in uso.')
    save(STATE, json.dumps(cfg))
    try:
        save(RULES, rules(cfg), 0o644)
        save(ENV, 'DMX_HOST=0.0.0.0\n', 0o644)
        for path, text in units(cfg).items():
            save(path, text, 0o644)
        run('systemctl', 'daemon-reload')
        run('systemctl', 'enable', '--now', GUARD.name, WIRE.name)
        activate(cfg, False, password)
        if cfg.get('usb'):
            try:
                activate(cfg, True, password)
            except (subprocess.CalledProcessError, ValueError) as error:
                print('5 GHz non attivata:', error)
                keep_low(cfg)
        run('systemctl', 'restart', MOTOR)
        for _ in range(25):
            try:
                with urllib.request.urlopen('http://127.0.0.1:8080/health', timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                pass
            time.sleep(0.5)
        else:
            raise ValueError('Motore non disponibile.')
        run(APP/'node', APP/'network-plan.mjs', 'configure', 'http', '127.0.0.1', '8080',
            '/var/lib/dea-smart-dmx', cfg['node'], cfg['broadcast'])
    except (Exception, KeyboardInterrupt):
        print('Configurazione interrotta. Ripristino della rete in corso.')
        undo(cfg)
        raise


def add_usb(cfg):
    require(not cfg.get('usb'), 'USB già abbinata. Ricollega la stessa scheda.')
    routes = json.loads(run('ip', '-j', '-4', 'route', 'show'))
    high = ipaddress.ip_network(HIGH, strict=False)
    require(not any(high.overlaps(ipaddress.ip_network(row['dst'], strict=False)) for row in routes
                    if row.get('dst', 'default') != 'default'), 'Rete 5 GHz già in uso.')
    r = radio(select('USB', devices()['usb']), True)
    require(yes('Attivare '+cfg['name']+' su '+r['dev']+' con la password esistente?'), 'Annullato.')
    password = run('nmcli', '--show-secrets', '-e', 'no', '-g', '802-11-wireless-security.psk',
                   'connection', 'show', 'uuid', cfg['low']['uid'])
    require(8 <= len(password) <= 63 and password.isprintable(), 'Password non disponibile.')
    new = dict(cfg, usb=r)
    run('nft', '-c', '-f', '-', data=rules(new))
    try:
        save(RULES, rules(new), 0o644)
        run('nft', '-f', RULES)
        activate(new, True, password)
        save(STATE, json.dumps(new))
    except (Exception, KeyboardInterrupt):
        forget(r)
        save(RULES, rules(cfg), 0o644)
        run('nft', '-f', RULES)
        raise


def status():
    print(run('ip', '-br', '-4', 'address'))
    print('Schede rilevate:', devices())
    if Path('/usr/bin/nmcli').exists():
        print(run('nmcli', '-f', 'DEVICE,TYPE,STATE,CONNECTION', 'device', 'status'))
    if STATE.exists() and os.geteuid() == 0:
        cfg = json.loads(STATE.read_text())
        print('Art-Net', cfg['wire'], 'nodo', cfg['node'], 'discovery', cfg['broadcast'])
        print('USB abbinata:', (cfg.get('usb') or {}).get('dev', 'no'))


def primary():
    conflicts = [STATE, RULES, ENV, GUARD, WIRE, DROP, BASE/'mini.nft',
                 Path('/etc/smart-dmx/dual-wifi.json')]
    require(not any(p.exists() for p in conflicts),
            'Configurazione già presente. Usa stato o --usb. Nessun file sovrascritto.')
    require(sys.stdin.isatty(), 'Usa un terminale interattivo.')
    dependencies()
    country = ask('Paese Wi-Fi ISO', 'IT').upper()
    require(re.fullmatch('[A-Z]{2}', country), 'Codice paese non valido.')
    run('iw', 'reg', 'set', country)
    time.sleep(2)
    found = devices()
    print('Schede rilevate:', found)
    cfg = dict(country=country, eth=select('Ethernet', found['eth']),
               low=radio(select('Wi-Fi interna', found['low']), False))
    if found['usb'] and yes('Abbinare anche la TP-Link 5 GHz?'):
        try:
            cfg['usb'] = radio(select('USB', found['usb']), True)
        except (ValueError, subprocess.CalledProcessError) as error:
            print('5 GHz non disponibile:', error)
    if not cfg.get('usb'):
        print('Per aggiungere la scheda in seguito usa sudo dea-smart-dmx-rete --usb.')
    cfg.update(name=ask('Nome base Wi-Fi', 'DEASmartDMX_1'),
               wire=ask('IPv4 Ethernet aggiuntivo con prefisso', '10.20.30.1/24'),
               node=ask('IP nodo Art-Net', '10.20.30.2'))
    validate(cfg, json.loads(run('ip', '-j', '-4', 'route', 'show')))
    print('2,4 GHz  low_'+cfg['name'], LOW)
    if cfg.get('usb'):
        print('5 GHz   ', cfg['name'], HIGH)
    print(cfg['eth'], 'DHCP invariato +', cfg['wire'], 'nodo', cfg['node'], 'discovery', cfg['broadcast'])
    print('La console sarà accessibile solo dal PC e dagli hotspot. Il riavvio del motore interrompe le luci.')
    require(yes('Salvare anche la destinazione nello show attivo e riavviare in simulazione?'), 'Annullato.')
    password = getpass.getpass('Password Wi-Fi (8–63 caratteri ASCII): ')
    require(8 <= len(password) <= 63 and password.isascii() and password.isprintable()
            and password == getpass.getpass('Ripeti password: '), 'Password non valida o diversa.')
    configure(cfg, password)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('azione', nargs='?', choices=['stato'])
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--check', action='store_true', help='Mostra le schede senza modifiche')
    group.add_argument('--usb', action='store_true', help='Abbina la TP-Link in seguito')
    group.add_argument('--undo', action='store_true', help='Rimuovi la rete creata dal wizard')
    args = parser.parse_args()
    if args.azione or args.check:
        status()
        return
    require(os.geteuid() == 0 and sys.stdin.isatty(), 'Usa sudo dea-smart-dmx-rete in un terminale.')
    os.umask(0o077)
    if args.undo or args.usb:
        require(STATE.exists(), 'Esegui prima sudo dea-smart-dmx-rete.')
        cfg = json.loads(STATE.read_text())
        if args.undo:
            require(yes('Rimuovere le reti DEA e riavviare il motore? La destinazione nello show resta salvata.'), 'Annullato.')
            undo(cfg)
        else:
            add_usb(cfg)
    else:
        primary()
    status()


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, EOFError, KeyboardInterrupt) as error:
        sys.exit(str(error) or 'Operazione interrotta.')
