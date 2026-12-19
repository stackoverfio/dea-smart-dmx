# Stato e roadmap

## Debian 0.6.1-beta.2 · revisione 5

Sul BRIX con le modifiche preliminari sono stati confermati Impulso e il ritorno dei BPM dopo la riconnessione USB. Da verificare su hardware il pacchetto finale, il passaggio tra i banchi, le Combo e il ritorno al tempo manuale.

## Debian amd64 · revisione 4

Collaudo fisico BRIX. Aggiornamento manuale da revisione 3 a 4 via Wi-Fi con dipendenze ALSA locali. Configurazione dello show e file di rete invariati. Motore in simulazione e blackout, kiosk e socket OTA attivi. Il servizio vede entrambe le porte MIDI della XDJ-XZ. La prova in lettura su XDJ-XZ (2) MIDI 1 ha rilevato 818 eventi CH1 e 933 CH2. Resta da verificare il crossfader.

OTA firmato tramite socket systemd. In ambiente isolato verificati firma non valida, pacchetto firmato reale, metadati e richiesta APT simulata. Da provare su un mini PC di test l’aggiornamento da una release GitHub successiva, il riavvio del servizio e la riconnessione dell’iPad con entrambi gli hotspot.

## Debian amd64 · revisione 3

- Wizard unico in `tools/debian/rete.py`. Profili Wi-Fi indipendenti, indirizzo Ethernet aggiuntivo e salvataggio della destinazione nello show attivo. Il pacchetto mantiene il comando precedente con `--legacy`.
- Collaudo fisico BRIX del 18 dicembre 2026 su Debian 13.8. Aggiornamento dalla revisione 2 alla 3 con configurazione manuale conservata. Con HDMI scollegato il kiosk si arresta. Al riavvio con TP-Link inserita e senza monitor il motore parte, Cage e Chromium restano spenti. Entrambi i profili originali sono attivi sui canali 6 e 36. Il controllo locale di /health risponde 200 su entrambi gli indirizzi. DHCP e indirizzo Art-Net coesistono e la rotta di discovery usa Ethernet. Nessuna prova sui fari.
- Restano la configurazione da zero con il wizard, la prova a freddo con e senza TP-Link e monitor e la verifica da iPad.

## Prestazioni 0.6

- 0.6.1-beta.1 in simulazione con due Live Chrome e prima risposta OFF ritardata di 550 ms. Il motore ha visto 650 impulsi su 650 da 80 ms a 130 BPM in 300 s. Il Test Live completo su viewport iPad ha registrato 9/9 impulsi e zero frame persi. Il report esclude gli errori Art-Net storici.
- Verificare su Safari il ritorno nel raggio Wi-Fi e la misura ws_open_ms dopo la modifica ai tentativi di riconnessione.
- Confrontare la Live ottimizzata sul monitor HDMI del Pi 4 con e senza iPad in una sessione prolungata. Verificare sui fari i tocchi rapidi di Tutto On e il ritorno ai pad con Reset override. Qt Quick è sospeso.
- Banco Pi 4, iPad e Archer T3U Plus, prova singola di 93 s sulla beta.2 con hotspot USB di prova. 196 comandi, media 17,7 ms, p95 31 ms, massimo 125 ms. WebSocket medio 5,7 ms. Nessun frame perso. Doppio hotspot permanente verificato separatamente dopo riavvio e cambio porta.

Confrontare sulla stessa Live e sullo stesso iPad 30 secondi a riposo e 30 secondi con fader e pad, annotando ogni report prima di rientrare. Verificare anche la risposta dei fari separatamente. Usare le misure per decidere le priorità tra rendering, telemetria, comandi e carico del Pi. Ripetere infine sotto carico prolungato.

## Prossimo collaudo

Sul Raspberry Pi con nodo e fari reali, verificare spegnimento e riavvio dall’app, recupero dopo perdita di corrente, nodo scollegato durante l’avvio e annullamento dell’attesa. Controllare pad toggle, blackout e comandi momentanei. Usare [lo script di aggiornamento PowerShell](tools/deploy-pi.ps1) per installare la versione da collaudare.

## Idee da riprendere

- Kiosk: collaudare su Pi 4 e Pi 5 con monitor HDMI, display touch, hotplug, Ctrl+Alt+F2/F7, memoria del browser sotto carico DMX.
- Packaging per uso locale su Windows e macOS.
- Pad MIDI fisici e nuovi ingressi. Riprendere dopo il collaudo della XDJ-XZ già integrata.

## Implementato e verificabile in locale

L’installatore verifica la prontezza del worker prima di confermare l’aggiornamento. Il Monitor DMX richiede i frame separatamente dalla telemetria. Il collaudo con iPad e console deve misurare il lag residuo e verificare la preparazione Pioneer dopo il riavvio.

La diagnosi Pro DJ Link mostra i valori per deck e separa l’ultimo dato ricevuto dal tempo valido per il clock. La verifica con la XDJ-XZ resta distinta dai test con pacchetti simulati.

La prova Pro DJ Link attiva aggiunge solo l’annuncio e la risoluzione ARP su un adattatore dedicato. Il collaudo con console deve verificare se gli stati unicast arrivano durante la prova.

La scheda Pioneer riunisce i modi Pro DJ Link e il monitor USB MIDI dei fader. Il clock combinato segue BPM e fase del deck scelto dai fader. La commutazione durante un mix fisico resta da collaudare.

Aggiornamenti Raspberry da release GitHub, con controllo su `sdmx-update`, changelog, conferma manuale e verifica SHA-256. Il collaudo richiede due release e una LAN DHCP con Internet collegata al Pi.

Worker DMX, simulatore, frame ArtDmx, discovery ArtPollReply, catalogo di fari reali e macchina del fumo, editor XY con zone e limiti, mapping per capacità, effetti procedurali a layer, clock, Smart Show, preset parziali, palette, location, stage 2D, backup, autenticazione, più client e servizio Raspberry.

La calibrazione può prendere il controllo di una testa con uscita DMX dedicata mentre il resto dello show continua.
L'editor mantiene il centro al centro della zona salvo scelta esplicita di un punto di mira indipendente. Il salvataggio di gruppo adatta posizione e dimensione della zona alla corsa di ogni testa.

In Live un tap richiama un campione nel colore fisso o modifica la selezione del singolo effetto. Una pressione prolungata apre la modifica del campione. Colore e dimmer possono seguire l’ordine fisico dei fari salvato nello Stage.
Il dimmer Live include Off per i gruppi selezionati.
La regia Live ha navigazione richiudibile, tre schede di controllo touch e una barra con comandi globali.
Il Reset master porta tutti i dimmer su Off, richiama la posizione fissa della zona dello show e cancella i comandi momentanei e i pad in attesa.
Live offre pad per show, richiamo quantizzato e riepilogo In onda. Live e Manuale si alternano alla regia. Il menu Show in fondo alla navigazione consente di cambiare impianto e apre la gestione degli show.
Il patch genera i gruppi Teste mobili e Fari fissi e i relativi preset dimmer. Modificare un predefinito dal pad salva una copia riutilizzabile.
Live offre Colori rapidi per gruppo e una scheda dedicata alle combo A/B. Il wizard Nuovo show propone patch e Stage e assegna i preset selezionati ai primi pad.
I pad possono richiamare insieme o separatamente colore, dimmer e movimento, con dissolvenza sui soli layer selezionati.
I pad supportano richiamo a due tap o Flash momentaneo, con ritorno agli effetti sottostanti.
Le scorciatoie da tastiera si salvano per pad e funzionano anche dal banco secondario in Live.
L'editor dei pad evidenzia gruppi e parametri e consente ritocchi locali al pad.
In Live il sync usa tasti per battuta e il movimento mostra le impostazioni direttamente nella scheda. Sono disponibili una palette RGB predefinita e richiami dei canali LED dedicati presenti nella selezione.
Dimmer mostra Distribuzione e forma con la stessa disposizione del Movimento. I giochi colore A/B si configurano con Tutte le luci selezionato.

## Parziale

- Art-Net usa una destinazione IPv4 comune a tutti gli universi. Le Impostazioni cercano i nodi anche in simulazione. In Live il polling periodico aggiorna le sottoscrizioni ai singoli universi. L’instradamento verso destinazioni diverse per universo è da aggiungere.
- Mapping DMX 16 bit per Pan/Tilt. Le altre capacità analogiche passano da un canale a 8 bit. Importazione OFL lineare con revisione manuale. I canali multifunzione complessi e le matrici vanno mappati a mano.
- Clock simulato e interno. Parametri Smart Show procedurali, con variazioni quantizzate e override. Nessuna analisi audio o riconoscimento automatico di sezioni musicali.
- Preset di layer e palette, layout salvabili, calibrazioni e location nel backup. Formati di preset autonomi per zone e configurazioni Smart Show da aggiungere.
- Il touch è implementato con Pointer Events. La prova su iPad, iPhone e Apple Pencil e l'installazione PWA reale restano da eseguire.
- L'anteprima isolata del prossimo look e il crossfade manuale fra due look sono da aggiungere.

## Successivi collaudi

1. Validare su Raspberry Pi 4/5 ARM64 e gateway reale. Misurare frequenza, deriva, latenza touch, comportamento dopo riavvio e perdita rete. Verificare timeout, blackout e shutter con le fixture reali.
2. Analizzare i file Sunlite forniti. Preparare campioni e golden tests prima di autorizzare l'importazione SSL/SSL2.
3. Collaudare sulla XDJ-XZ standalone il ricevitore Pro DJ Link passivo, la disponibilità dei BPM dei singoli deck e dello stato master. La fase resta al clock interno. [Guida al collaudo](DJLINK_SETUP.md) · [Analisi Pro DJ Link di Deep Symmetry](https://djl-analysis.deepsymmetry.org/djl-analysis/beats.html)
4. Valutare geometria Advanced da punti di riferimento, simulazione 3D e analisi audio locale.
