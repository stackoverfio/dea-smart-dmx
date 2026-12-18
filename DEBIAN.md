# DEA SMART DMX su Debian per PC

Un unico pacchetto **amd64** per CPU Intel e AMD x86 a 64 bit, inclusi Gigabyte BRIX GB-BSi3HA-6100 e NiPoGi AK1PLUS N100. Destinazione prevista Debian 12 o 13 con systemd. Il Raspberry Pi usa [l’installatore ARM64](RASPBERRY_INSTALL.md).

## Mini PC dedicato senza desktop

Consigliato Debian 13 amd64 netinst con Ethernet in DHCP su una rete con Internet. Puoi usare l’installazione grafica. Lascia vuota la password di root per usare sudo con il primo utente. Nella selezione software scegli solo **Server SSH** e **Utilità di sistema standard**. Evita un disco che richiede lo sblocco manuale se vuoi l’avvio incustodito. Dopo il riavvio è normale vedere il login testuale.

## Installazione

Controlla con `dpkg --print-architecture` che il risultato sia `amd64`. Copia in una cartella vuota il file `_amd64.deb` e il corrispondente `.deb.sha256` dello stesso pacchetto. Apri un terminale in quella cartella.

```bash
sha256sum -c ./*.deb.sha256 && sudo apt install ./*.deb
systemctl status dea-smart-dmx --no-pager
sudo cat /var/lib/dea-smart-dmx/access-key
```

Apri [la console locale](http://127.0.0.1:8080) nel browser e inserisci la chiave. Il servizio parte anche senza monitor. Node.js 24.24.0 è incluso e privato dell’app. APT può richiedere Internet per le dipendenze di sistema mancanti.

Per trasferire uno show, esporta un backup JSON dal controller attuale e usa **Impostazioni → Ripristino JSON** sul PC. Verifica prima in simulazione. Evita che il PC e il Pi trasmettano insieme allo stesso universo sullo stesso nodo.

## Schermo automatico senza desktop

Dopo aver installato il pacchetto, con Internet disponibile e senza un gestore di accesso grafico, esegui

```bash
sudo dea-smart-dmx-kiosk installa
sudo dea-smart-dmx-kiosk stato
```

Il comando installa Cage e Chromium e abilita la sessione dedicata su tty7. Usa `attiva` al posto di `installa` se tutte le dipendenze sono già presenti. Con monitor collegato appare il logo durante il caricamento dell’app. Il boot di Debian rimane invariato. Senza monitor il motore resta attivo e il kiosk attende il collegamento. Chi ha accesso fisico allo schermo può comandare le luci grazie all’accesso locale automatico.

Con **Ctrl+Alt+F2** vai al login testuale e con **Ctrl+Alt+F7** torni alla console luci. Usa `sudo dea-smart-dmx-kiosk ferma` per sospendere lo schermo fino al riavvio e `sudo dea-smart-dmx-kiosk avvia` per riaprirlo. Con `sudo dea-smart-dmx-kiosk disattiva` disabiliti l’avvio e rimuovi il token. Il motore resta attivo. Per la diagnostica usa `journalctl -u dea-smart-dmx-kiosk -b --no-pager`.

## Alternativa con desktop già installato

Con una sessione grafica aperta, installa `xdg-utils` per la voce DEA SMART DMX nel menu applicazioni. Per una finestra Chromium a schermo intero esegui come utente del desktop il secondo comando.

```bash
sudo apt install xdg-utils chromium
dea-smart-dmx --kiosk
```

Per aprirla a ogni accesso puoi aggiungere `dea-smart-dmx --kiosk` alle applicazioni di avvio del desktop. Con Alt+F4 chiudi la finestra. Il servizio luci continua a girare. Il pacchetto conserva il desktop e le impostazioni di accesso del PC.

## Hotspot e Art-Net sul mini PC

Dopo aver installato il pacchetto, collega Ethernet al router con Internet e, se disponibile, la TP-Link. Da console locale o via SSH su Ethernet, a show fermo, esegui un solo comando.

```bash
sudo dea-smart-dmx-rete
```

Il programma propone le dipendenze mancanti tramite APT. Per il firmware Realtek serve la sezione Debian `non-free-firmware`. Conferma il paese in cui stai usando il PC, scegli le schede se ce ne sono più di una e rispondi **s** per abbinare la TP-Link. Accetta i valori proposti con Invio oppure personalizza nome base, indirizzo Ethernet e nodo. Il nome base può contenere fino a 28 caratteri. Usa la stessa password WPA2 per le due reti, digitandola due volte nel terminale.

| Funzione | Valori proposti |
|---|---|
| Interna 2,4 GHz | `low_DEASmartDMX_1`, canale 6, [console](http://192.168.50.1:8080) |
| TP-Link USB 5 GHz | `DEASmartDMX_1`, canale 36, [console](http://192.168.51.1:8080) |
| Ethernet | DHCP esistente più `10.20.30.1/24` |
| Destinazione dello show attivo | Nodo `10.20.30.2`, discovery `10.20.30.255` |

La rete Ethernet può restare sotto ifupdown. Il wizard aggiunge l’indirizzo al PC e calcola il broadcast dal prefisso. Il nodo fisico deve avere l’IP indicato. Il motore si riavvia in simulazione. La porta 8080 è accessibile dal PC e dalle radio configurate. Le regole nftables bloccano l’inoltro dagli hotspot verso Ethernet e il traffico Art-Net in ingresso dal Wi-Fi. Per l’accesso dall’iPad usa la chiave dell’app, distinta dalla password Wi-Fi.

La radio interna funziona anche senza USB. Per la prima associazione della TP-Link, se assente durante l’installazione, inseriscila ed esegui `sudo dea-smart-dmx-rete --usb`. Usa il profilo esistente senza riavviare né la radio interna né il motore. Dopo l’abbinamento NetworkManager riattiva la 5 GHz quando ritrova la stessa scheda con il nome di interfaccia e il MAC registrati. Se il canale 36 non è disponibile, verifica driver e paese Wi-Fi.

- `sudo dea-smart-dmx-rete stato` mostra interfacce e parametri senza password. Anche `--check` è in sola lettura.
- `sudo dea-smart-dmx-rete --undo` elimina i profili, l’indirizzo aggiuntivo, le unità e le regole del wizard. Eseguilo da Ethernet o dalla console, prima di disinstallare il pacchetto se vuoi rimuovere anche la rete. Riavvia il motore e conserva la destinazione nello show, i pacchetti APT e il paese Wi-Fi corrente.
- Le configurazioni precedenti del BRIX restano invariate. Per le installazioni storiche con Ethernet interamente gestita da NetworkManager, il wizard precedente è disponibile con `--legacy` e richiede LAN già abilitata. Il vecchio `smart-dmx-wifi` è riservato ai profili di quel wizard.

## Alternativa con accesso dalla LAN esistente

Solo se non usi gli hotspot e vuoi accedere da una LAN fidata, imposta `DMX_HOST=0.0.0.0` in `/etc/default/dea-smart-dmx` e a show fermo esegui `sudo systemctl restart dea-smart-dmx`. In questa modalità la console ascolta su tutte le interfacce IPv4. Evita l’inoltro della porta su Internet. Ripristina `127.0.0.1` e riavvia il servizio per tornare al solo PC.

## Aggiornamenti OTA dalla revisione 4

Per passare dalla revisione 3 alla 4 installa una volta il nuovo pacchetto con APT a show fermo. Le configurazioni di rete esistenti rimangono valide. Da **Impostazioni → Aggiornamenti** sul PC o su un dispositivo autenticato puoi poi scegliere il canale Stabile o Beta. Il mini PC richiede Internet per contattare GitHub. La verifica automatica ogni 30 minuti non avvia installazioni.

Con Art-Net spento e nessuna prova del wizard attiva, conferma l’aggiornamento. Il motore verifica la firma, salva `prima-aggiornamento.sqlite` nella cartella dati e richiede l’installazione al servizio di sistema. Il servizio verifica firma, SHA-256, versione e architettura prima di usare APT. La console si ricollega dopo il riavvio del motore. Mantieni alimentazione e rete durante tutta la procedura.

Se l’installazione fallisce controlla `sudo journalctl -u 'dea-smart-dmx-ota@*' -b` e lo stato del pacchetto. Conserva un backup JSON e il precedente .deb. Il ritorno alla versione precedente è manuale.

## Manutenzione

- Controlla i log con `journalctl -u dea-smart-dmx -n 60 --no-pager`. Dalla revisione 4 APT installa anche `alsa-utils`. Sulla XDJ-XZ collega la porta USB-B posteriore con un cavo dati e abilita **Mixer MIDI Message → SEND**. Controlla `amidi -l` e scegli l’ingresso in **Impostazioni → Pioneer → USB MIDI**. Pro DJ Link usa la rete e funziona indipendentemente da USB MIDI.
- Per aggiornare, esporta prima lo show e ripeti l’installazione con il nuovo pacchetto a banco fermo. APT ordina `0.6.1~beta.1-1` prima di `0.6.1-1`. I dati rimangono in `/var/lib/dea-smart-dmx`.
- Con `sudo apt remove dea-smart-dmx` rimuovi il programma. I dati e i profili di rete creati esplicitamente rimangono sul computer.
- I comandi di alimentazione e il recupero automatico dell’uscita restano specifici dell’installazione Raspberry.
