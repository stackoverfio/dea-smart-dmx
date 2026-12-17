# DEA SMART DMX su Raspberry Pi, dalla microSD al primo show

Installa **Raspberry Pi OS Lite (64-bit)** su un Raspberry Pi 4 o 5. Il Pi esegue DEA SMART DMX come servizio. Telefono, iPad o PC aprono il controller dal browser collegandosi al Wi-Fi del Pi. Durante lo show la porta Ethernet collega il nodo Art-Net. Quando serve aggiornare, puoi collegare la stessa porta a un router con DHCP e Internet.

### Spegnimento, riavvio e recupero dello show

Apri **Raspberry Pi** nell’app e scegli **Spegni** o **Riavvia**. Entrambi chiedono conferma. Da SSH puoi usare `sudo poweroff` e `sudo reboot`. Per uno spegnimento programmato usa uno di questi comandi e attendi l’arresto del Pi prima di togliere corrente.

Abilita **Attiva ripristino automatico** nella stessa pagina per salvare lo stato Live nel database locale. Al riavvio di Raspberry Pi OS vengono recuperati show, pad toggle, scene applicate, livelli, blackout e vista di controllo. Gli effetti ripartono dalla loro configurazione, con una nuova fase. Fumo, Flash, Tutto On, strobo a pressione, calibrazione, test DMX e pad in coda richiedono un nuovo comando.

Se Art-Net era acceso in unicast, il Pi attende fino a 90 secondi che il nodo configurato confermi tutti gli universi del patch. Durante l’attesa la barra laterale mostra **In attesa** e dalla pagina **Raspberry Pi** puoi annullare il ripristino. Con un nodo silenzioso, il broadcast legacy o un checkpoint incompatibile, Art-Net va riattivato a mano. Il riavvio del solo servizio parte in simulazione. Dopo la riconnessione l’iPad riabilita i comandi.

## 1. Prepara la microSD

Servono il Raspberry Pi, il suo alimentatore, una microSD, un PC con lettore di schede, monitor e tastiera per la prima configurazione, un cavo Ethernet e il nodo Art-Net con la sua alimentazione.

1. Sul PC scarica e apri [Raspberry Pi Imager](https://www.raspberrypi.com/software/).
2. Scegli il modello del Raspberry, **Raspberry Pi OS Lite (64-bit)** e la microSD. Controlla la scheda selezionata prima della scrittura, perché Imager ne cancella il contenuto.
3. Nelle impostazioni di Imager, imposta un nome host, per esempio `smartdmx`, un utente, per esempio `operatore`, e una password per quell'utente. Imposta paese, fuso orario e tastiera. Abilita **SSH** per copiare l'installatore dal PC. Per la prima connessione usa il cavo Ethernet al router.
4. Scrivi la scheda, inseriscila nel Raspberry e accendilo con monitor e tastiera collegati. Accedi con l'utente creato in Imager.

[Guida ufficiale a Raspberry Pi Imager](https://www.raspberrypi.com/documentation/computers/imager.html)

## 2. Prepara il Raspberry e copia l'installatore

Con il Pi collegato al router, esegui questi comandi **sul Raspberry**. `uname -m` deve mostrare `aarch64` e NetworkManager deve risultare `active`.

```bash
uname -m
systemctl is-active NetworkManager
sudo apt update
sudo apt full-upgrade
sudo apt install -y ca-certificates curl xz-utils nftables
```

Se il sistema richiede un riavvio, esegui `sudo reboot`, quindi accedi di nuovo. Basta l'installatore autonomo `Installa-Smart-DMX-Raspberry.sh`. Contiene l'app e installa Node.js 24 ARM64 se serve, verificandone il checksum. Con lo ZIP `Smart-DMX-Raspberry.zip` puoi invece estrarre l'intero pacchetto sul Pi ed eseguire il suo `install.sh` con le stesse opzioni.

Scarica sul PC lo script autonomo dagli allegati della release. Dal terminale del PC, nella cartella in cui hai scaricato il file, esegui:

```powershell
scp .\Installa-Smart-DMX-Raspberry.sh operatore@smartdmx.local:~/
```

Sostituisci `operatore` e `smartdmx` con i nomi scelti in Imager. Se `smartdmx.local` non risponde, leggi l'IP assegnato dal router con `hostname -I` sul Pi e usa quell'IP nel comando `scp`. Su Linux o macOS usa `./Installa-Smart-DMX-Raspberry.sh` come percorso del file.

Se hai copiato anche lo SHA-256 della release, verifica il file sul Pi dalla stessa cartella:

```bash
sha256sum -c Installa-Smart-DMX-Raspberry.sh.sha256
```

## 3. Configura il nodo Art-Net

Per un **Electroconcept Node 1 Univers Art-Net/sACN**, alimenta il nodo, collegalo al PC via USB e apri [DMX Tools](https://dmx-tools.electroconcept.fr/) in Chrome o Edge. In **IP Setting** scegli **Static**, IP `10.20.30.2`, maschera `255.255.255.0` e protocollo **Art-Net**. In **DMX 1 Setting** imposta la porta come **uscita DMX** e l'universo di uscita su `0`. Salva e verifica in **Infos** l'indirizzo in uso. Per un altro nodo usa la sua procedura, mantenendo IP, maschera e universo coerenti con questa guida. [Manuale Electroconcept](https://www.boutique-electroconcept.com/media/Productattachments/n/o/node1.pdf)

Durante l'installazione il Pi usa il router. Durante lo show il collegamento è **Pi → Ethernet → nodo Art-Net → DMX → primo faro**. Tieni il faro spento fino alla prova in simulazione.

## 4. Installa DEA SMART DMX e configura la rete

Esegui il comando dalla console del Raspberry, con il Pi ancora collegato al router:

```bash
cd ~
sudo bash Installa-Smart-DMX-Raspberry.sh --rete
```

Quando compare il wizard di rete, sposta il cavo Ethernet dal router al nodo Art-Net acceso. Attendi che il collegamento Ethernet sia attivo prima di applicare le impostazioni.

| Impostazione del wizard | Valore per questa guida |
| --- | --- |
| Interfaccia Wi-Fi | `wlan0`, se corrisponde a quella mostrata |
| Interfaccia Ethernet | `eth0`, se corrisponde a quella mostrata |
| Nome hotspot | `SmartDMX` o un nome a scelta |
| Password hotspot | Una password a scelta, da 8 a 63 caratteri ASCII |
| IP Wi-Fi del Pi | `192.168.50.1/24` |
| IP Ethernet del Pi | `10.20.30.1/24` |
| IP del nodo Art-Net | `10.20.30.2` |
| Isolamento Art-Net dal Wi-Fi | Sì |
| Client DHCP separato per gli aggiornamenti | Sì |

Scegli sottoreti diverse per hotspot, Art-Net e router. Per esempio, un router su `192.168.1.0/24` va bene con i valori della tabella. Se cambi la subnet Art-Net, aggiorna anche l'IP e la maschera sul nodo.

Quando NetworkManager attiva i profili, collega il telefono o l'iPad all'hotspot e apri [http://192.168.50.1:8080](http://192.168.50.1:8080). Se il dispositivo segnala che l'hotspot è senza Internet, scegli di restare connesso. Quando vedi la pagina di accesso, conferma dalla console del Pi entro il tempo indicato. Senza conferma, il controllo temporaneo scade dopo 150 secondi e NetworkManager ripristina la rete precedente. L'installatore salva nello show attivo l'IP del nodo e l'indirizzo di discovery, `10.20.30.255` per l'esempio. [Documentazione NetworkManager](https://networkmanager.pages.freedesktop.org/NetworkManager/NetworkManager/nmcli-examples.html)

### Doppio hotspot USB

Con una seconda scheda Wi-Fi puoi tenere l’iPad sulla rete a 5 GHz e usare la radio interna come riserva. Il comando è opzionale. L’installazione dell’app da sola lascia le reti come sono.

| Radio | Nome Wi-Fi | Indirizzo nel browser con le impostazioni predefinite |
| --- | --- | --- |
| USB, 5 GHz, canale 36 | `DEA Smart DMX` | http://192.168.51.1:8080 |
| Interna, 2,4 GHz | `low_DEA Smart DMX` | http://192.168.50.1:8080 |

Entrambe usano la password attuale dell’hotspot interno. I profili NetworkManager richiedono RSN e AES-CCMP per traffico individuale e di gruppo, escludono TKIP e impostano WPS su disabilitato. Se Windows propone un PIN, scegli di connetterti con la chiave di sicurezza e inserisci la password Wi-Fi. La chiave di accesso all’app resta separata. Il comando conserva l’indirizzo interno esistente. Se hai configurato IP, HTTPS o porta diversi, adegua i link. Il controller deve ascoltare anche sull’indirizzo della rete USB. Per la riserva salva entrambi gli indirizzi e seleziona la rete corrispondente sull’iPad.

**Prima della prova** completa il wizard `--rete` con la scheda interna e verifica che il profilo `Smart DMX Hotspot` sia attivo in modalità AP condivisa WPA-PSK. Usa una seconda scheda USB libera con driver, firmware e supporto AP sul canale 36 nel paese impostato. La rete `192.168.51.0/24` deve essere libera. Sul banco di prova abbiamo usato Raspberry Pi 4 e TP-Link Archer T3U Plus V1 (USB `2357:0138`). Con questa combinazione abbiamo verificato anche la riattivazione automatica dopo lo spostamento tra due porte USB 3. Dopo un riavvio del Pi abbiamo verificato la visibilità di entrambe le reti, l’accesso da iPhone sulla rete interna e la risposta del controller da PC sulla rete USB. Controlla la revisione e le capacità del driver anche se il nome commerciale coincide.

**A banco fermo**, collega la chiavetta ed esegui dalla console locale del controller. Il cambio di SSID interrompe Wi-Fi e SSH.

```bash
sudo smart-dmx-wifi --check
sudo smart-dmx-wifi
```

Il primo comando verifica i prerequisiti senza cambiare la rete. Se hai più schede USB, usa `nmcli device status` e aggiungi ad entrambi i comandi `--usb wlan1` sostituendo il nome effettivo. Il secondo salva il profilo USB, prova ad attivarlo e solo dopo rinomina la rete interna. La password viene copiata al momento della configurazione. Prima di rifare il wizard, cambiare password o sostituire la chiavetta usa `sudo smart-dmx-wifi --undo`, poi ripeti la configurazione.

**Avvio e cambio porta.** Una regola udev riconosce il MAC permanente della chiavetta all’avvio e quando viene reinserita. Il servizio `smart-dmx-5g.service` identifica l’interfaccia corrente, applica le regole nftables e attiva il profilo `Smart DMX 5 GHz`. Per questo il profilo USB ha l’autoconnect di NetworkManager disattivato. Le regole bloccano l’inoltro da e verso la radio USB e il traffico UDP diretto alla porta Art-Net 6454 in ingresso da quella radio. Scollegando la chiavetta si interrompe la sessione a 5 GHz. La scheda interna rimane disponibile. Prima di un live prova il riavvio, il reinserimento in un’altra porta e l’accesso da entrambe le reti.

```bash
nmcli device status
iw dev
sudo journalctl -b -u smart-dmx-5g.service --no-pager
sudo nft list table inet smart_dmx_5g
```

**Controllo della rete interna all’avvio.** NetworkManager avvia la radio interna anche senza la chiavetta. A 45 secondi dall’accensione, `smart-dmx-low.timer` avvia un controllo una tantum. Se la radio è libera o usa il profilo previsto senza client associati, il servizio riattiva solo quel profilo e verifica la modalità AP e l’indirizzo IPv4. Se c’è un client collegato o la radio è occupata da un altro profilo, lascia la connessione invariata. Il controllo locale non misura la visibilità radio. Verifica entrambi i nomi dall’iPad dopo circa un minuto.

Il comando di configurazione abilita il timer dal prossimo avvio. Per aggiungerlo a un doppio hotspot preesistente, aggiorna il comando e usa `sudo smart-dmx-wifi --enable-low`. Per leggere l’esito usa `sudo journalctl -b -u smart-dmx-low.service`.

**Ripristino.** Esegui `sudo smart-dmx-wifi --undo` dalla console locale per rimuovere l’hotspot USB e ripristinare nome, banda e avvio automatico precedenti della radio interna. La chiavetta può essere scollegata. La rete interna conserva le impostazioni AES-CCMP e WPS disabilitato.

**Altri Raspberry o PC Debian.** Ripeti la procedura su ogni macchina. I file generati contengono identificatori locali e il profilo Wi-Fi contiene la password. L’installatore completo Raspberry richiede ARM64. Su Debian con systemd, udev e NetworkManager puoi installare separatamente il comando dalla radice di questo repository. Su un PC prepara prima un hotspot interno NetworkManager con il nome profilo e le impostazioni indicate sopra. Questa procedura installa solo la gestione Wi-Fi. Il funzionamento su PC dipende dalle schede e dai driver e va collaudato sul dispositivo.

```bash
sudo apt install python3 network-manager dnsmasq-base iw ethtool nftables iproute2
sudo install -m 755 deploy/dual-wifi.py /usr/local/sbin/smart-dmx-wifi
sudo smart-dmx-wifi --check
sudo smart-dmx-wifi
```

## 5. Accedi e prova un faro

1. Leggi la chiave di accesso sul Pi e usala nel browser. In **Impostazioni → Password di accesso** puoi creare la password dell'app. La chiave rimane disponibile per il recupero.

   ```bash
   sudo cat /var/lib/smart-dmx/access-key
   ```

2. In **Show** crea uno show vuoto, oppure importa quello del PC da **Impostazioni → Ripristino JSON**. In **Patch** aggiungi un faro reale e seleziona la modalità impostata sul faro. Per la prima prova usa un solo apparecchio. Imposta lo stesso indirizzo sul faro e nel Patch, per esempio `1`. Usa il Port-Address Art-Net `0` del nodo.
3. In **Impostazioni** controlla IP del nodo e discovery nello show caricato. Le impostazioni Art-Net appartengono allo show, quindi esegui il controllo anche dopo un'importazione. Resta in **Simulazione**, apri **LiveSim** o **Monitor DMX** e prova un colore e il dimmer.
4. Collega il cavo DMX dal nodo al faro e accendilo. Verifica che il faro sia in modalità DMX. Con il profilo reale convalidato, apri la barra laterale, tocca **Art-Net → Spento** in fondo e conferma. La trasmissione parte in blackout. Quando sei pronto, rilascia il blackout e alza il dimmer a un livello basso. Verifica nel **Monitor DMX** i canali e il nodo rilevato. A fine prova, tocca **Art-Net → Acceso** e conferma il ritorno in simulazione.

Se il faro non risponde, controlla alimentazione del nodo, cavo, universo, indirizzo e modalità DMX del faro. Se il nodo riceve Art-Net ma non risponde al discovery, puoi provare **Unicast manuale senza discovery** nelle impostazioni. [Configurazione Art-Net](ARTNET_SETUP.md)

## 6. Prova il cambio cavo e aggiorna

**Dal PC di sviluppo**. A show fermo, con Python 3 e OpenSSH disponibili su Windows, esegui dalla radice del progetto:

```powershell
.\tools\deploy-pi.ps1
# Oppure usa un IP, un host o un alias SSH diverso
.\tools\deploy-pi.ps1 -Target dea@192.168.50.1
```

Il valore predefinito è `dea@smartdmx.local`. Puoi impostare `SMART_DMX_PI` nella tua sessione PowerShell per usare un’altra destinazione come predefinita. Il comando crea un nuovo pacchetto dai file locali, lo trasferisce con SCP, verifica lo SHA-256 sul Pi ed esegue l’installatore con `--solo-app`. Usa la chiave configurata in SSH e lascia a `sudo` l’eventuale richiesta della password. L’installatore conferma l’aggiornamento dopo la risposta di `/health`. Con `-PackOnly` genera i file in `dist` dal PC.

A show fermo, scollega il cavo dal nodo e collega il Raspberry al router. Attendi l'assegnazione DHCP e controlla che `sdmx-update` abbia un IPv4 e una route predefinita:

```bash
ip -4 addr show dev sdmx-update
ip -4 route show default dev sdmx-update
```

Il profilo Art-Net resta statico sulla porta fisica. `sdmx-update` ha un proprio indirizzo MAC e usa la stessa porta solo per la rete di aggiornamento. Il firewall blocca Art-Net, l'inoltro e le connessioni in ingresso non richieste su quell'interfaccia. Alcune LAN consentono un solo MAC per porta. Se il DHCP virtuale è bloccato, usa l'aggiornamento da file qui sotto.

**Dall’app**. Apri **Impostazioni → Aggiornamenti** e attendi la verifica. Se è disponibile una release stabile più recente, la scheda mostra la versione e il changelog. Spegni Art-Net e chiudi la prova del wizard, quindi premi **Installa aggiornamento**. Il controllo usa `sdmx-update`, verifica lo SHA-256 dell’installer e riavvia l’app. Per attivare questa funzione su un Pi con una versione precedente alla 0.2.0, installa la 0.2.0 una volta da file.

**Dall’app con un file**. Scarica `Installa-Smart-DMX-Raspberry.sh` e `Installa-Smart-DMX-Raspberry.sh.sha256` dalla release sul PC o sull’iPad. In **Impostazioni → Aggiornamenti**, sezione **Aggiorna da file**, seleziona i due file insieme. Con Art-Net spento l’app carica fino a 16 MB, confronta lo SHA-256, controlla che sia un installer Smart DMX completo e non più vecchio di quello installato, quindi mostra **Installa**. Il servizio `smart-dmx-ota` ripete i controlli come root e usa `smart-dmx-aggiorna`, con backup del database e ritorno automatico alla versione precedente se il controller non riparte. Non servono SSH né password di sudo. Questa funzione arriva con la versione successiva alla 0.2.9: il primo aggiornamento va fatto da GitHub o da terminale.

**Da terminale con Internet**. Usa l’URL HTTPS dell’allegato `Installa-Smart-DMX-Raspberry.sh` e i 64 caratteri SHA-256 del file della stessa release.

```bash
sudo smart-dmx-aggiorna 'URL_HTTPS_DELLA_RELEASE' 'SHA256_DELLA_RELEASE'
```

L'aggiornatore scarica solo quando l'interfaccia dedicata ha ricevuto un lease DHCP e la route. Controlla lo SHA-256 prima di avviare l'installatore. Il servizio si riavvia durante l'aggiornamento.

**Da un file copiato sul Pi** — avvia il nuovo script autonomo anche senza Internet, se sul Pi è già disponibile il runtime richiesto:

```bash
sudo bash Installa-Smart-DMX-Raspberry.sh --solo-app
```

In entrambi i casi l'installatore salva un backup del database prima di reinstallare il servizio. La cartella dati è `/var/lib/smart-dmx`. Ricollega il nodo al termine e rifai la prova di un faro.

Se avevi già installato Smart DMX con il vecchio wizard statico, aggiungi il client DHCP degli aggiornamenti senza riconfigurare hotspot e Art-Net:

```bash
sudo bash Installa-Smart-DMX-Raspberry.sh --dhcp-update
```

## Controlli dal terminale

| Comando | Cosa controlla |
| --- | --- |
| `sudo systemctl status smart-dmx --no-pager` | Stato del servizio |
| `sudo journalctl -u smart-dmx -n 40 --no-pager` | Ultime righe del log |
| `sudo journalctl -u smart-dmx-ota -n 40 --no-pager` | Diagnosi dell’installazione dall’app |
| `curl --fail http://127.0.0.1:8080/health` | Risposta del server con la configurazione HTTP predefinita |
| `nmcli device status` | Stato di Wi-Fi, Ethernet e interfaccia DHCP |
| `ip -4 addr show dev eth0` | Indirizzo Art-Net del Pi, usando il nome Ethernet scelto nel wizard |
| `smart-dmx-kiosk stato` | Schermo locale (kiosk) e monitor collegati: vedi la [guida](GUIDA_UTENTE.md#monitor-collegato-al-raspberry-kiosk) |
| `sudo journalctl -u smart-dmx-kiosk -n 40 --no-pager` | Log del browser sullo schermo locale |

Per rifare il wizard usa `--rete` dalla console locale. Se parti dai sorgenti estratti, usa `sudo bash deploy/bootstrap.sh --rete`.

Se **Cerca nodi Art-Net** restituisce `uv_interface_addresses` con errore `97`, controlla l'unità effettiva con `systemctl show smart-dmx -p RestrictAddressFamilies`. La ricerca richiede `AF_NETLINK` per leggere gli indirizzi locali del Pi. Aggiorna il pacchetto con `--solo-app`. Se hai personalizzato `RestrictAddressFamilies` in un override, aggiungi `AF_NETLINK` alla sua lista e riavvia il servizio. [Documentazione systemd](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#RestrictAddressFamilies=)

### Uso dal browser su iPad e iPhone

Il browser funziona sull'hotspot anche con il normale indirizzo HTTP. Per usare il service worker e l'installazione PWA serve HTTPS con un certificato che iOS riconosca, emesso per il DNS locale o per l'IP che apri. Metti certificato e chiave in una directory leggibile dal servizio e usa `sudo systemctl edit smart-dmx`:

```ini
[Service]
Environment=DMX_TLS_CERT=/etc/smart-dmx/cert.pem
Environment=DMX_TLS_KEY=/etc/smart-dmx/key.pem
```

Esegui `sudo systemctl daemon-reload` e `sudo systemctl restart smart-dmx`. Apri l'URL HTTPS in Safari e seleziona **Condividi → Aggiungi alla schermata Home**.

### Allegati da pubblicare nella release GitHub

Esegui `python tools/package-raspberry.py` dalla cartella del progetto. Pubblica una release stabile con un tag `vMAJOR.MINOR.PATCH` uguale alla versione in `package.json` e inserisci il changelog nel corpo della release. Carica insieme `Installa-Smart-DMX-Raspberry.sh`, `Installa-Smart-DMX-Raspberry.sh.sha256` e `Smart-DMX-Raspberry.zip` dalla cartella `dist`. Il nome dello script e lo SHA-256 esposto da GitHub identificano l’asset installabile dall’app.
