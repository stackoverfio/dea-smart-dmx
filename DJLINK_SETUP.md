# Pro DJ Link passivo con XDJ-XZ

DEA SMART DMX mostra annunci, BPM nominale, pitch e battuta dai pacchetti che arrivano sulla porta Ethernet dedicata. Se abiliti Music Sync, il clock usa il BPM effettivo. La battuta riportata dalla console compare in diagnosi. Fase e inizio misura del clock interno si impostano ancora dal controller.

Il ricevitore non si annuncia come player e non risponde alla console. La preparazione blocca anche i frame in uscita del Raspberry su quella porta. La preparazione resta valida per quell’adattatore (riconosciuto dall’indirizzo MAC) anche dopo un riavvio del Pi o se lo scolleghi e ricolleghi: NetworkManager lo ignora e una regola udev riapplica i filtri prima che l’interfaccia salga. Per annullarla rimuovi `/etc/NetworkManager/conf.d/90-smart-dmx-djlink.conf` e `/etc/udev/rules.d/90-smart-dmx-djlink.rules`. Prima del collaudo dal vivo verifica la ricezione dopo un riavvio.

## Preparazione

1. Installa l’aggiornamento DEA SMART DMX sul Raspberry Pi con `--solo-app`. La ricezione usa Python 3 e `tc` di iproute2. Se mancano, collegati a una rete con Internet ed esegui:

   ```bash
   sudo apt install python3 iproute2
   sudo systemctl enable --now smart-dmx-djlink.socket
   ```

2. Inserisci l’adattatore USB–Ethernet nel Pi, lasciando libero il connettore RJ45. Da SSH via hotspot trova il nome aggiunto dal sistema:

   ```bash
   ip -br link
   ```

3. Sostituisci `enxNOME` con il nome dell’adattatore USB dedicato. Il comando lo toglie dalla gestione di NetworkManager, disabilita gli indirizzi locali e blocca l’uscita Ethernet:

   ```bash
   sudo smart-dmx-prepara-djlink enxNOME
   ```

   Per la rete integrata nel cavo USB‑B della XDJ‑XZ usa `sudo smart-dmx-prepara-djlink --usb-console enxNOME`. Questo comando riconosce l’adattatore Pioneer specifico e installa il filtro di sola ricezione prima di riconfigurarlo. La regola per MAC richiama la preparazione dopo il riavvio e a ogni collegamento.

4. Collega il cavo dalla porta **LINK (EXTENSION)** della XDJ-XZ all’adattatore. L’Ethernet integrata del Pi serve il nodo Art-Net e l’hotspot serve il dispositivo di controllo. [Manuale XDJ-XZ, collegamenti](https://www.pioneer-dj.de/wp-content/uploads/2024/02/Pioneer-XDJ-XZ-User-Manual.pdf#page=24)

## Primo test in simulazione

1. In **Impostazioni → Pioneer → Pro DJ Link passivo**, scegli l’adattatore da **Interfaccia di ascolto**, lascia **Dispositivo** su **Automatico** e premi **Salva Pioneer**. Il salvataggio associa la porta al suo MAC. Lascia spento **Usa i BPM ricevuti per Music Sync** durante il primo controllo.
2. Sul deck 1 riproduci dalla chiavetta un brano analizzato con rekordbox. Controlla se aumentano i contatori UDP e se compaiono nome, numero dispositivo e BPM effettivi. Sposta il fader del tempo e confronta i valori con il display della console.
3. Ripeti sul deck 2. In **Automatico**, un canale On Air con un BPM valido ha la priorità. Se più deck sono On Air, rimane selezionato quello già seguito. Alla prima selezione ha la precedenza il Tempo Master tra i deck On Air, poi il numero di deck più basso. Se nessuna sorgente On Air ha un BPM utilizzabile, vale il Tempo Master. Con i soli beat, il ricevitore attende due beat regolari per agganciare una nuova sorgente. In diagnosi, **On Air dal mixer** elenca i canali segnalati dal mixer e **Selezionato** indica il deck che guida il clock. Puoi scegliere un deck preciso per escludere la selezione automatica.
4. Quando i valori coincidono, attiva **Usa i BPM ricevuti per Music Sync**, salva e verifica la dicitura **DJ LINK** nella barra del BPM. Quando i beat e gli stati con un BPM valido cessano, il controller riprende il clock interno.

## Come leggere la diagnosi

Ogni scheda mostra la sorgente del BPM, il pitch, la battuta, gli ultimi pacchetti e gli stati ricevuti. Il simbolo `—` indica un dato assente o uno stato scaduto. Gli intervalli sono misurati dal beat ricevuto e corretti in base al pitch. Con il solo traffico di annunci e beat, i campi Play, Sync, Tempo Master e posizione nel brano possono restare vuoti.

| Risultato | Cosa indica |
| --- | --- |
| Cavo scollegato o link assente | L’adattatore è aperto in ascolto e il kernel non rileva il collegamento fisico |
| Link attivo con contatori a zero | Nessun datagramma per le porte Pro DJ Link osservate è arrivato sulla porta dedicata |
| Sale solo 50000 | La console si annuncia. Il ricevitore attende ancora beat su 50001 |
| Sale 50001 senza BPM | Sono arrivati datagrammi sulla porta beat, ma il formato, il dispositivo o la frequenza dei beat non consente il lock |
| BPM visibili, 50002 a zero | I beat bastano per calcolare il BPM. Il master resta incerto senza uno stato che lo identifichi |

**Esporta diagnosi** salva le impostazioni del ricevitore, i contatori, i tipi di pacchetto e le sorgenti viste. Per verificare il socket e il filtro in uscita sul Pi:

```bash
systemctl is-active smart-dmx-djlink.socket
sudo journalctl -u 'smart-dmx-djlink@*.service' -n 40 --no-pager
sudo tc -s filter show dev enxNOME egress
```

L’emissione dei beat dalla XDJ-XZ in standalone va verificata sulla console e sul firmware in uso. Gli stati dettagliati possono essere indirizzati solo ai dispositivi che si presentano come peer. In questa modalità il controller continua ad ascoltare anche se arrivano soltanto gli annunci. [Formato dei beat](https://djl-analysis.deepsymmetry.org/djl-analysis/beats.html) · [Stati e limiti dell’ascolto passivo](https://djl-analysis.deepsymmetry.org/djl-analysis/vcdj.html)

## Prova attiva con un annuncio di presenza

La modalità passiva funziona all’avvio. La prova attiva si avvia esplicitamente da SSH su un adattatore già preparato in sola ricezione. Usa la porta **LINK (EXTENSION)** e fai la prima prova fuori dallo show, con la sola XDJ-XZ sul collegamento dedicato.

```bash
sudo smart-dmx-annuncia-djlink eth1 --console 169.254.114.208 --player 7 --seconds 60
```

Aggiorna l’IP della console con quello mostrato in diagnosi. Gli ID ammessi vanno da 7 a 15. Il Pi ascolta prima di trasmettere e ferma la prova se rileva l’ID selezionato o un conflitto per il proprio indirizzo link-local. Tramite `--address` puoi scegliere un indirizzo link-local diverso da quello della console. L’indirizzo è usato esclusivamente dall’annunciatore e resta fuori dalla configurazione IP dell’interfaccia Linux.

Il filtro lascia passare gli annunci di presenza e l’ARP necessario per verificare l’indirizzo e rispondere alla XDJ-XZ. Play, Sync, comandi di Master, beat generati e richieste di metadati restano fuori dal traffico ammesso. La chiusura del terminale, Ctrl+C o la scadenza della sessione terminano la prova. Il filtro di sola ricezione viene ripristinato alla chiusura.

In **Impostazioni → Pioneer → Pro DJ Link attivo** puoi copiare il comando e vedere se l’annuncio è in corso. Durante la prova, guarda **UDP 50002** e nella sezione passiva controlla **Ultimo stato**, **Tempo Master** e **On Air**. Se il contatore resta a zero, quella configurazione della console non ha risposto all’annuncio semplice. La prova usa annunci di presenza senza negoziare assegnazioni di canale. [Limiti XDJ-XZ sulla rete Pro DJ Link](https://djl-analysis.deepsymmetry.org/djl-analysis/startup.html#xdj-xz-and-similar-device-limitations)

## Diagnosi dei fader via USB MIDI

Collega la **USB-B posteriore** della XDJ-XZ al Raspberry e lascia i deck in riproduzione da chiavetta. Sulla console abilita **UTILITY → MIXER MIDI MESSAGE → SEND**. Sul Pi, installa `alsa-utils` se `amidi` non è disponibile.

In **Impostazioni → Pioneer → USB MIDI**, seleziona l’ingresso **XDJ-XZ (2) MIDI 1** e premi **Salva Pioneer**. Muovi i controlli per vedere le posizioni. Per usare il lettore da terminale, disattiva prima l’ingresso nell’app per liberare la porta ALSA.

Per far scegliere il deck ai fader, attiva **Scegli il deck dai fader MIDI**. In **Pro DJ Link passivo** lascia **Dispositivo → Automatico** e attiva **Usa i BPM ricevuti per Music Sync**. Muovi CH 1 e CH 2 una volta perché la console invia le posizioni quando cambiano. Il crossfader entra nella stima quando sono state lette la sua posizione e le due assegnazioni A, THRU o B. Durante il mix, con livelli vicini, il clock mantiene il deck già selezionato. Il passaggio richiede beat validi dal deck in ingresso. Se il MIDI è scollegato o le posizioni sono ancora sconosciute, Smart DMX usa la selezione Pro DJ Link. La scelta manuale di un deck ha precedenza.

Quando il deck è scelto via MIDI, Smart DMX corregge gradualmente la fase sui beat Pro DJ Link. I fader forniscono una stima del mix in base alla loro posizione. L’app conserva la progressione della misura e dei cue quantizzati durante il cambio.

```bash
smart-dmx-midi-xz --list
smart-dmx-midi-xz --port hw:2,0,0
```

Sostituisci `hw:2,0,0` con l’ingresso ottenuto dalla lista. Muovi un fader per volta, poi il crossfader e i selettori A, THRU e B. Il lettore mostra gli eventi che riceve. Il test lascia il mixer operativo in standalone e non apre una porta MIDI di uscita. [Tabella MIDI ufficiale XDJ-XZ](https://www.pioneerdj.com/-/media/pioneerdj/software-info/system/xdj-xz/xdj-xz_midi_message_list_e1.pdf#page=3)

### Collaudo sul Raspberry con XDJ-XZ

- Con la prova attiva Pro DJ Link sono arrivati 314 pacchetti di stato sulla porta `50002`. In diagnosi sono comparsi Tempo Master, On Air e Play per entrambi i deck. Alla scadenza è stato verificato il ripristino del filtro passivo su `eth1`.
- In USB la console ha esposto due porte MIDI e una scheda di rete separata. Il mixer ha inviato il fader CH 2, il crossfader e gli stati B e THRU del selettore CH 1 sulla porta **XDJ-XZ (2) MIDI 1**. La porta numerica ALSA era `hw:3,0,0` durante la prova. L’interfaccia di rete USB della console è stata disattivata per mantenere soltanto l’ingresso MIDI su quel cavo.
