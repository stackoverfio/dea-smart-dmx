#!/usr/bin/python3 -I
"""Due hotspot Smart DMX. Eseguire dalla console locale con NetworkManager."""
import argparse
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import uuid

os.environ.update(PATH='/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin', LC_ALL='C')
LOW = 'low_DEA Smart DMX'
HIGH = 'DEA Smart DMX'
NAME = 'Smart DMX 5 GHz'
NET = ipaddress.ip_network('192.168.51.0/24')
STATE = Path('/etc/smart-dmx/dual-wifi.json')
PROFILE = Path('/etc/NetworkManager/system-connections/smart-dmx-5g.nmconnection')
RULE = Path('/etc/udev/rules.d/90-smart-dmx-5g.rules')
UNIT = Path('/etc/systemd/system/smart-dmx-5g.service')
SERVICE = """[Unit]
Description=Smart DMX 5 GHz
After=NetworkManager.service nftables.service
Requires=NetworkManager.service
StartLimitIntervalSec=120
StartLimitBurst=6

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/smart-dmx-wifi --start
Restart=on-failure
RestartSec=5
"""
RECOVERY = Path('/etc/systemd/system/smart-dmx-low.service')
TIMER = RECOVERY.with_suffix('.timer')
LOW_SERVICE = """[Unit]
Description=Smart DMX internal hotspot startup check
After=NetworkManager.service
Wants=NetworkManager.service
ConditionPathExists=/etc/smart-dmx/dual-wifi.json
StartLimitIntervalSec=180
StartLimitBurst=3

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/smart-dmx-wifi --recover-low
Restart=on-failure
RestartSec=10
"""
LOW_TIMER = """[Unit]
Description=Check the internal Smart DMX hotspot once after boot

[Timer]
OnBootSec=45s
AccuracySec=1s

[Install]
WantedBy=timers.target
"""

def enable_low():
    for path, text in ((RECOVERY,LOW_SERVICE),(TIMER,LOW_TIMER)):
        require(not path.exists() or path.read_text()==text, 'Unità già presente: '+str(path))
    save(RECOVERY,LOW_SERVICE,0o644)
    save(TIMER,LOW_TIMER,0o644)
    run('systemctl','daemon-reload')
    # Senza --now: nessuna riconnessione durante lo show o l'installazione.
    run('systemctl','enable',TIMER.name)

def recover_low(cfg):
    dev, uid = check_device(cfg['wifi']), cfg['low']
    require(prop(uid,'802-11-wireless.mode')=='ap' and
            prop(uid,'802-11-wireless.ssid')==LOW and
            prop(uid,'connection.interface-name')==dev, 'Profilo interno cambiato.')
    require(permanent(dev)!=cfg['mac'], 'La radio USB occupa il nome della radio interna.')
    if any(d==dev and u!=uid for u,d,_ in active()):
        print('Interfaccia occupata da un altro profilo, nessun intervento.')
        return
    # AP-ENABLED può precedere la reale visibilità della rete dopo il boot.
    if run('iw','dev',dev,'station','dump').strip():
        print('Client presente sulla rete interna, nessun intervento.')
        return
    nm('--wait','30','connection','up','uuid',uid,'ifname',dev)
    info=run('iw','dev',dev,'info').splitlines()
    require('type AP' in [line.strip() for line in info] and
            nm('-g','GENERAL.CON-UUID','device','show',dev)==uid and
            nm('-g','IP4.ADDRESS','device','show',dev), 'Hotspot interno non pronto.')
    print('Hotspot interno riattivato con indirizzo IPv4.')

def run(*args, data=None, check=True):
    return subprocess.run(args, input=data, text=True, stdout=subprocess.PIPE,
                          check=check).stdout.rstrip('\n')

def nm(*args):
    return run('nmcli','-e','no',*args)

def prop(uid, key):
    return nm('-g',key,'connection','show','uuid',uid)

def require(condition, message):
    if not condition:
        raise ValueError(message)

def save(path, text, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, mode='w', delete=False) as f:
        f.write(text)
    os.chmod(f.name, mode)
    os.replace(f.name, path)

def check_device(dev):
    require(re.fullmatch(r'[A-Za-z0-9_.-]{1,15}', dev) and dev not in ('.','..'),
            'Nome interfaccia non valido.')
    return dev

def permanent(dev):
    mac = run('ethtool','-P',check_device(dev)).split()[-1].lower()
    require(re.fullmatch(r'([0-9a-f]{2}:){5}[0-9a-f]{2}',mac) and mac != '00:00:00:00:00:00',
            'MAC permanente non disponibile.')
    return mac

def active():
    return [line.split(':',2) for line in nm('-t','-f','UUID,DEVICE,NAME',
            'connection','show','--active').splitlines()]

def plan(requested):
    rows = active()
    internal = [(uid,dev) for uid,dev,name in rows if name == 'Smart DMX Hotspot']
    require(len(internal)==1, 'Attiva prima Smart DMX Hotspot con il wizard --rete.')
    low, wifi = internal[0]
    require(prop(low,'802-11-wireless.mode')=='ap' and prop(low,'ipv4.method')=='shared'
            and prop(low,'802-11-wireless-security.key-mgmt')=='wpa-psk',
            'Serve un hotspot interno condiviso WPA-PSK.')
    devices = [line.split(':')[0] for line in nm('-t','-f','DEVICE,TYPE','device').splitlines()
               if line.endswith(':wifi') and line.split(':')[0]!=wifi]
    usb = [dev for dev in devices if any(p.name.startswith('usb') for p in
           (Path('/sys/class/net')/dev/'device').resolve().parents)]
    if not requested:
        require(len(usb)==1, 'Collega una sola Wi-Fi USB o specifica il dispositivo con --usb NOME.')
        requested = usb[0]
    require(requested in usb, 'Serve una seconda scheda Wi-Fi USB.')
    dev = check_device(requested)
    used = [name for uid,d,name in rows if d==dev]
    require(not used or (used==[NAME] and STATE.exists()),
            'Wi-Fi USB occupata da un altro profilo.')
    require(nm('-g','WIFI-PROPERTIES.AP,WIFI-PROPERTIES.5GHZ','device','show',dev).splitlines()
            == ['yes','yes'], 'Driver senza supporto AP o 5 GHz.')
    phy = (Path('/sys/class/net')/dev/'phy80211').resolve().name
    channel = next((s for s in run('iw','phy',phy,'info').splitlines() if ' MHz [36]' in s),'')
    require(channel and not any(k in channel.lower() for k in ('no ir','disabled','radar')),
            'Canale 36 non disponibile. Controlla driver e paese Wi-Fi.')
    for route in json.loads(run('ip','-j','-4','route','show')):
        dst = route.get('dst','default')
        if dst=='default' or (used and route.get('dev')==dev and dst==str(NET)):
            continue
        require(not NET.overlaps(ipaddress.ip_network(dst,strict=False)), 'Rete già in uso: '+dst)
    return dict(low=low, wifi=wifi, dev=dev, mac=permanent(dev),
                ssid=prop(low,'802-11-wireless.ssid'), band=prop(low,'802-11-wireless.band'),
                auto=prop(low,'connection.autoconnect'), high=str(uuid.uuid4()))

def profile(cfg, psk):
    require(8<=len(psk)<=64 and '\n' not in psk and '\r' not in psk, 'Password Wi-Fi non disponibile.')
    key = psk.replace('\\','\\\\').replace(' ','\\s').replace('\t','\\t')
    return f"""[connection]
id={NAME}
uuid={cfg['high']}
type=wifi
autoconnect=false
[wifi]
mac-address={cfg['mac']}
mode=ap
band=a
channel=36
powersave=2
ssid={HIGH}
[wifi-security]
key-mgmt=wpa-psk
proto=rsn;
pairwise=ccmp;
group=ccmp;
wps-method=1
psk={key}
[ipv4]
method=shared
address1=192.168.51.1/24
never-default=true
[ipv6]
method=disabled
"""

def start(cfg, dev):
    require(permanent(dev)==cfg['mac'], 'MAC della scheda USB diverso da quello configurato.')
    require(not any(d==dev and uid!=cfg['high'] for uid,d,name in active()),
            'Scheda USB occupata.')
    # Prima le regole, poi il DHCP. Una porta diversa può cambiare il nome Linux.
    run('nft','-f','-',data=f"""add table inet smart_dmx_5g
delete table inet smart_dmx_5g
table inet smart_dmx_5g {{
 chain forward {{ type filter hook forward priority -10; policy accept;
  iifname "{dev}" drop
  oifname "{dev}" drop
 }}
 chain input {{ type filter hook input priority -10; policy accept;
  iifname "{dev}" udp dport 6454 drop
 }}
}}
""")
    nm('--wait','30','connection','up','uuid',cfg['high'],'ifname',dev)
    require('channel 36 ' in run('iw','dev',dev,'info'), 'Canale 36 non attivato.')

def reload_services():
    run('systemctl','daemon-reload')
    run('udevadm','control','--reload-rules')

def internal(cfg, restore=False):
    uid = cfg['low']
    nm('connection','modify','uuid',uid,'wifi.ssid',cfg['ssid'] if restore else LOW,
       'wifi.band',cfg['band'] if restore else 'bg',
       'wifi-sec.proto','rsn','wifi-sec.pairwise','ccmp','wifi-sec.group','ccmp',
       'wifi-sec.wps-method','disabled',
       'connection.autoconnect',cfg['auto'] if restore else 'yes')
    nm('--wait','30','connection','up','uuid',uid,'ifname',cfg['wifi'])

def undo(cfg, restore=True):
    if TIMER.exists():
        run('systemctl','disable','--now',TIMER.name)
    if RECOVERY.exists():
        run('systemctl','stop',RECOVERY.name)
    TIMER.unlink(missing_ok=True)
    RECOVERY.unlink(missing_ok=True)
    if restore:
        internal(cfg, True)
    RULE.unlink(missing_ok=True)
    run('udevadm','control','--reload-rules')
    run('systemctl','stop','smart-dmx-5g.service',check=False)
    if cfg['high'] in nm('-g','UUID','connection','show').splitlines():
        nm('connection','delete','uuid',cfg['high'])
    PROFILE.unlink(missing_ok=True)
    UNIT.unlink(missing_ok=True)
    reload_services()
    if 'table inet smart_dmx_5g' in run('nft','list','tables').splitlines():
        run('nft','delete','table','inet','smart_dmx_5g')
    STATE.unlink(missing_ok=True)
    print('Ripristinato',cfg['ssid'])

def setup(cfg):
    require('table inet smart_dmx_5g' not in run('nft','list','tables').splitlines(),
            'Tabella smart_dmx_5g già presente.')
    require(not any(p.exists() for p in (RULE,UNIT,PROFILE,RECOVERY,TIMER)), 'File 5 GHz già presenti. Controlla la configurazione.')
    psk = nm('--show-secrets','-g','802-11-wireless-security.psk','connection','show','uuid',cfg['low'])
    content = profile(cfg,psk)
    changed=False
    save(STATE,json.dumps(cfg))
    try:
        save(PROFILE,content)
        nm('connection','load',str(PROFILE))
        require(prop(cfg['high'],'802-11-wireless.ssid')==HIGH,'Profilo non caricato.')
        save(UNIT,SERVICE,0o644)
        save(RULE,'SUBSYSTEM=="net", ACTION=="add", ATTR{address}=="'+cfg['mac']+
             '", TAG+="systemd", ENV{SYSTEMD_WANTS}+="smart-dmx-5g.service"\n',0o644)
        reload_services()
        run('systemctl','start','smart-dmx-5g.service')
        require((cfg['high'],cfg['dev']) in [(u,d) for u,d,n in active()],
                'Hotspot USB non attivato.')
        print('5 GHz attiva. Cambio ora il nome della rete interna.',flush=True)
        changed=True
        internal(cfg)
        enable_low()
    except (Exception, KeyboardInterrupt):
        print('Errore di attivazione, ripristino in corso.',file=sys.stderr)
        undo(cfg,changed)
        raise

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--check',action='store_true',help='Verifica senza cambiare la rete')
    group.add_argument('--undo',action='store_true',help='Ripristina il nome interno e rimuovi il secondo hotspot')
    group.add_argument('--recover-low',action='store_true',help=argparse.SUPPRESS)
    group.add_argument('--enable-low',action='store_true',help='Abilita il controllo interno dal prossimo avvio')
    group.add_argument('--start',action='store_true',help=argparse.SUPPRESS)
    parser.add_argument('--usb',help='Nome della scheda USB se ne hai più di una')
    args=parser.parse_args()
    require(os.geteuid()==0,'Usa sudo smart-dmx-wifi')
    for exe in ('nmcli','ip','iw','ethtool','nft','systemctl','udevadm'):
        require(shutil.which(exe), 'Comando mancante: '+exe)
    if args.start or args.undo or args.recover_low or args.enable_low:
        require(STATE.exists(),'Doppio hotspot non configurato.')
        cfg=json.loads(STATE.read_text())
        if args.enable_low:
            return enable_low()
        if args.recover_low:
            return recover_low(cfg)
        if args.undo:
            return undo(cfg)
        for iface in Path('/sys/class/net').iterdir():
            if (iface/'phy80211').exists() and permanent(iface.name)==cfg['mac']:
                return start(cfg,iface.name)
        raise ValueError('Adattatore USB non disponibile.')
    cfg=plan(args.usb)
    print(cfg['dev'],cfg['mac'],'→',HIGH,'· 192.168.51.1/24')
    print(cfg['wifi'],cfg['ssid'],'→',LOW,'·',prop(cfg['low'],'ipv4.addresses'))
    if args.check:
        return
    if STATE.exists():
        old=json.loads(STATE.read_text())
        require(old['mac']==cfg['mac'] and old['low']==cfg['low'],'Esegui prima --undo per cambiare scheda o profilo.')
        if not any(u==old['high'] for u,d,n in active()):
            run('systemctl','restart','smart-dmx-5g.service')
        enable_low()
        print('Doppio hotspot già configurato.')
        return
    require(Path('/usr/local/sbin/smart-dmx-wifi').exists(),'Installa prima smart-dmx-wifi in /usr/local/sbin.')
    setup(cfg)
    print('Doppio hotspot attivo. Password invariata.')

if __name__=='__main__':
    os.umask(0o077)
    try:
        main()
    except (OSError,ValueError,subprocess.CalledProcessError) as e:
        sys.exit(str(e))
