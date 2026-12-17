"""Prove senza privilegi. Nessun comando di rete viene eseguito."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('wifi',Path(__file__).resolve().parents[1]/'deploy/dual-wifi.py')
wifi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wifi)
cfg = dict(high='123',low='456',wifi='wlan0',dev='wlan1',mac='00:11:22:33:44:55',
           ssid='Prima',auto='yes',band='')

class DualWifi(unittest.TestCase):
    def test_profile(self):
        text = wifi.profile(cfg,'pass word\\x')
        for line in ['ssid=DEA Smart DMX','mac-address='+cfg['mac'],'autoconnect=false',
                     'proto=rsn;','pairwise=ccmp;','group=ccmp;','wps-method=1',
                     'channel=36','band=a','address1=192.168.51.1/24',r'psk=pass\sword\\x']:
            self.assertIn(line,text.splitlines())
        self.assertNotIn('interface-name=',text)
        with self.assertRaises(ValueError):
            wifi.profile(cfg,'password\n[connection]')

    def test_hotplug(self):
        with patch.object(wifi,'permanent',return_value=cfg['mac']), \
             patch.object(wifi,'active',return_value=[]), patch.object(wifi,'run') as command:
            command.return_value='channel 36 (5180 MHz)'
            wifi.start(cfg,'wlx001122334455')
            rules, up, _ = command.call_args_list
            self.assertEqual(rules.args[0],'nft')
            self.assertIn('iifname "wlx001122334455" udp dport 6454 drop',rules.kwargs['data'])
            self.assertIn('oifname "wlx001122334455" drop',rules.kwargs['data'])
            self.assertEqual(up.args[-2:],('ifname','wlx001122334455'))
            command.reset_mock()
            with self.assertRaises(ValueError):
                wifi.start(dict(cfg,mac='00:00:00:00:00:01'),'wlan1')
            command.assert_not_called()

    def test_restore(self):
        with patch.object(wifi,'nm') as nm:
            wifi.internal(cfg)
            self.assertIn('low_DEA Smart DMX',nm.call_args_list[0].args)
            options=nm.call_args_list[0].args
            for key,expected in [('proto','rsn'),('pairwise','ccmp'),('group','ccmp'),('wps-method','disabled')]:
                self.assertEqual(options[options.index('wifi-sec.'+key)+1],expected)
            wifi.internal(cfg,True)
            self.assertIn('Prima',nm.call_args_list[2].args)

    def test_low_boot(self):
        def command(*args):
            if args[-1]=='dump':
                return ''
            if args[-1]=='info':
                return '    type AP'
            if 'GENERAL.CON-UUID' in args:
                return cfg['low']
            if 'IP4.ADDRESS' in args:
                return '192.168.50.1/24'
            return ''
        with patch.object(wifi,'prop',side_effect=lambda u,k: {
                '802-11-wireless.mode':'ap','802-11-wireless.ssid':wifi.LOW,
                'connection.interface-name':'wlan0'}[k]), \
             patch.object(wifi,'permanent',return_value='00:11:22:33:44:66') as mac, \
             patch.object(wifi,'active',return_value=[('456','wlan0','Smart DMX Hotspot')]) as active, \
             patch.object(wifi,'run',return_value='Station client') as run:
            wifi.recover_low(cfg)
            run.assert_called_once_with('iw','dev','wlan0','station','dump')
            run.reset_mock()
            active.return_value=[('other','wlan0','Other')]
            wifi.recover_low(cfg)
            run.assert_not_called()
            active.return_value=[]
            run.side_effect=command
            wifi.recover_low(cfg)
            calls=[c.args for c in run.call_args_list if 'up' in c.args]
            self.assertEqual(calls,[('nmcli','-e','no','--wait','30','connection','up','uuid','456','ifname','wlan0')])
            mac.return_value=cfg['mac']
            with self.assertRaises(ValueError):
                wifi.recover_low(cfg)

    def test_rollback(self):
        with tempfile.TemporaryDirectory() as folder, \
             patch.multiple(wifi,**{name:Path(folder)/name for name in ['STATE','PROFILE','RULE','UNIT','TIMER','RECOVERY']}), \
             patch.object(wifi,'run',return_value=''), patch.object(wifi,'nm',return_value='test key!'), \
             patch.object(wifi,'prop',return_value=wifi.HIGH), \
             patch.object(wifi,'active',return_value=[]), patch.object(wifi,'internal') as change:
            with self.assertRaises(ValueError):
                wifi.setup(cfg)
            change.assert_not_called()
            self.assertEqual(list(Path(folder).iterdir()),[])

if __name__ == '__main__':
    unittest.main()
