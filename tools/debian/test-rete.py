"""Prove isolate sul contenuto del deb. Nessuna modifica alla rete dell'host."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from unittest.mock import patch

app = Path(sys.argv[1])
spec = importlib.util.spec_from_file_location('rete', app/'rete.py')
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)
r.APP = app
cfg = dict(name='DEASmartDMX_1', wire='10.20.30.1/24', node='10.20.30.2',
           eth='enp0s31f6', country='IT', low=dict(dev='wlp2s0', uid='internal', mac='00:11:22:33:44:55'))
usb = dict(dev='wlx112233445566', uid='external', mac='00:11:22:33:44:66')
r.validate(cfg, [{'dst':'default'}, {'dst':'10.1.23.0/24'}])
assert cfg['broadcast'] == '10.20.30.255'
for changes, routes in [({'name':'test\nssid=x'}, []), ({'wire':'192.168.51.1/24'}, []),
                        ({}, [{'dst':'10.20.30.0/24'}]), ({}, [{'dst':'192.168.50.0/23'}])]:
    try:
        r.validate(dict(cfg, **changes), routes)
    except ValueError:
        continue
    raise AssertionError('Input non valido accettato')
calls = []
password = 'prova WiFi\\test'


def fake(*args, **kwargs):
    calls.append(args)
    if args[0] == 'ip' and '-j' in args:
        return '[]'
    if 'IP4.ADDRESS' in args:
        return r.LOW if args[-1] == cfg['low']['dev'] else r.HIGH
    if '--show-secrets' in args:
        return password
    if 'UUID' in args:
        return 'internal\nexternal'
    return ''


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    for attr in ('STATE','RULES','ENV','GUARD','WIRE','DROP','NM'):
        setattr(r, attr, root/getattr(r, attr).name)
    with patch.object(r, 'run', side_effect=fake), patch.object(r.urllib.request, 'urlopen') as response:
        response.return_value.__enter__.return_value.status = 200
        r.configure(cfg, password)
        low = r.file_for(cfg['low'])
        assert 'ssid=low_DEASmartDMX_1' in low.read_text() and 'channel=6' in low.read_text()
        assert low.stat().st_mode & 0o777 == 0o600
        assert 'replace 10.20.30.1/24 brd + dev enp0s31f6' in r.WIRE.read_text()
        assert not any('flush' in call for call in calls)
        assert not any(password in str(call) for call in calls)
        assert 'psk' not in r.STATE.read_text()
        assert 'DMX_HOST=0.0.0.0' in r.ENV.read_text()
        assert 'tcp dport 8080 drop' in r.RULES.read_text()
        units = [r.GUARD, r.WIRE]
        for unit in units:
            test = root/('test-'+unit.name)
            test.write_text('\n'.join('ExecStart=/bin/true' if line.startswith('ExecStart=') else line
                                      for line in unit.read_text().splitlines())+'\n')
            subprocess.run(['systemd-analyze','verify',str(test)],check=True)
            test.unlink()
        calls.clear()
        with patch.object(r,'radio',return_value=usb), patch.object(r,'yes',return_value=True), \
             patch.object(r,'devices',return_value={'usb':[usb['dev']]}):
            r.add_usb(cfg)
        assert not any('restart' in c or 'wlp2s0' in c for c in calls)
        high = r.file_for(usb)
        assert 'channel=36' in high.read_text() and 'ssid=DEASmartDMX_1' in high.read_text()
        assert r.HIGH in high.read_text() and usb['dev'] in r.RULES.read_text()
        assert all(r'psk=prova\sWiFi\\test' in p.read_text() for p in (low,high))
        r.undo(json.loads(r.STATE.read_text()))
        assert not any(p.exists() for p in (low,high,r.STATE,r.GUARD,r.WIRE,r.ENV,r.DROP,r.RULES))
        r.configure(dict(cfg,usb=usb),password)
        assert high.exists() and low.exists()
        r.undo(dict(cfg,usb=usb))
        activate = r.activate
        def detach(config, high, secret):
            if high:
                raise ValueError('USB scollegata durante la configurazione')
            activate(config, high, secret)
        with patch.object(r, 'activate', side_effect=detach):
            r.configure(dict(cfg,usb=usb),password)
            assert low.exists() and not high.exists()
            assert 'usb' not in json.loads(r.STATE.read_text())
            assert usb['dev'] not in r.RULES.read_text()
            r.undo(cfg)
        with patch.object(r, 'activate', side_effect=ValueError('Simulazione errore')):
            try:
                r.configure(cfg,password)
            except ValueError as exc:
                assert str(exc) == 'Simulazione errore'
            else:
                raise AssertionError('Mancato rollback')
        assert not any(p.exists() for p in (r.STATE,r.GUARD,r.WIRE,r.ENV,r.DROP,r.RULES))
print('Debian rete OK: 2,4 GHz, aggiunta USB, doppio hotspot, conflitti, rimozione e rollback')
