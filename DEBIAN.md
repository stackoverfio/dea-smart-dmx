# DEA SMART DMX su Debian per PC

Un unico pacchetto **amd64** per CPU Intel e AMD x86 a 64 bit, inclusi Gigabyte BRIX GB-BSi3HA-6100 e NiPoGi AK1PLUS N100. Destinazione prevista Debian 12 o 13 con systemd. Il Raspberry Pi usa [l’installatore ARM64](RASPBERRY_INSTALL.md).

## Installazione

Controlla con `dpkg --print-architecture` che il risultato sia `amd64`. Dalla [release scelta](https://github.com/stackoverfio/dea-smart-dmx/releases) scarica il file `_amd64.deb` e il corrispondente `.deb.sha256` in una cartella vuota. Apri un terminale in quella cartella.

```bash
sha256sum -c ./*.deb.sha256 && sudo apt install ./*.deb
systemctl status dea-smart-dmx --no-pager
sudo cat /var/lib/dea-smart-dmx/access-key
```

Apri [la console locale](http://127.0.0.1:8080) nel browser e inserisci la chiave. Il servizio parte anche senza monitor. Node.js 24.24.0 è incluso e privato dell’app. APT può richiedere Internet per le dipendenze di sistema mancanti.

Per trasferire uno show, esporta un backup JSON dal controller attuale e usa **Impostazioni → Ripristino JSON** sul PC. Verifica prima in simulazione. Evita che il PC e il Pi trasmettano insieme allo stesso universo sullo stesso nodo.

## Desktop e schermo intero

Con una sessione grafica aperta, installa `xdg-utils` per la voce DEA SMART DMX nel menu applicazioni. Per una finestra Chromium a schermo intero esegui come utente del desktop il secondo comando.

```bash
sudo apt install xdg-utils chromium
dea-smart-dmx --kiosk
```

Per aprirla a ogni accesso puoi aggiungere `dea-smart-dmx --kiosk` alle applicazioni di avvio del desktop. Con Alt+F4 chiudi la finestra. Il servizio luci continua a girare. Il pacchetto conserva il desktop e le impostazioni di accesso del PC.

## Controllo da iPad

L’installazione lascia intatte le reti e abilita soltanto l’accesso dal PC. Per usare l’iPad su una rete locale fidata, a show fermo esegui i comandi seguenti. Il riavvio del servizio interrompe l’uscita e riporta il controller in simulazione.

```bash
sudo sed -i 's/^DMX_HOST=.*/DMX_HOST=0.0.0.0/' /etc/default/dea-smart-dmx
sudo systemctl restart dea-smart-dmx
ip -br -4 address
```

Apri sul tablet l’indirizzo IPv4 del PC sulla rete condivisa, porta 8080. Con `0.0.0.0` il server HTTP ascolta su tutte le interfacce IPv4. Usa una rete dedicata, senza inoltro della porta su Internet. Per tornare al solo PC ripristina `DMX_HOST=127.0.0.1` e riavvia il servizio.

### Hotspot diretto e Art-Net facoltativi

Su un PC dedicato con NetworkManager attivo, scheda Wi-Fi compatibile con modalità AP ed Ethernet gestita da NetworkManager, dopo aver abilitato la LAN usa la console locale. Il wizard modifica i profili, può interrompere SSH e propone di aggiornare la destinazione Art-Net dello show. Controlla prima i nomi mostrati da `nmcli`, spesso diversi da `wlan0` e `eth0`.

```bash
sudo apt install network-manager dnsmasq-base nftables iw ethtool
nmcli device status
sudo dea-smart-dmx-rete
```

Con i valori proposti l’iPad apre `http://192.168.50.1:8080`. La porta Ethernet usa `10.20.30.1/24` e il nodo Art-Net `10.20.30.2`. Se la scheda interna non supporta AP puoi usare la TP-Link come unico hotspot.

Per aggiungere la TP-Link come **secondo** hotspot dopo aver configurato quello interno, esegui `sudo smart-dmx-wifi --check`. Solo se il controllo riesce, esegui `sudo smart-dmx-wifi`. La rete USB diventa **DEA Smart DMX** su `http://192.168.51.1:8080` e quella interna **low_DEA Smart DMX**. Dipende da driver, firmware e disponibilità del canale 36. Per rimuovere il secondo hotspot usa `sudo smart-dmx-wifi --undo` dalla console del PC prima della disinstallazione.

## Manutenzione

- Controlla i log con `journalctl -u dea-smart-dmx -n 60 --no-pager`. Per il MIDI XDJ-XZ installa anche `alsa-utils`.
- Per aggiornare, esporta prima lo show e ripeti l’installazione con il nuovo pacchetto a banco fermo. APT ordina `0.6.1~beta.1-1` prima di `0.6.1-1`. I dati rimangono in `/var/lib/dea-smart-dmx`.
- Con `sudo apt remove dea-smart-dmx` rimuovi il programma. I dati e i profili di rete creati esplicitamente rimangono sul computer.
- Gli aggiornamenti OTA dall’app, i comandi di alimentazione, il recupero automatico dell’uscita e la gestione del terminale del Pi restano specifici dell’installazione Raspberry. Su PC usa APT e i comandi di sistema.
