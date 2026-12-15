# Pro DJ Link passivo con XDJ-XZ

DEA SMART DMX mostra annunci, BPM nominale, pitch e battuta dai pacchetti che arrivano sulla porta Ethernet dedicata. Se abiliti Music Sync, il clock usa il BPM effettivo. La battuta riportata dalla console compare in diagnosi. Fase e inizio misura del clock interno si impostano ancora dal controller.

Il ricevitore non si annuncia come player e non risponde alla console. La preparazione blocca anche i frame in uscita del Raspberry su quella porta. Ripeti la preparazione dopo un riavvio del Pi o se scolleghi l’adattatore USB.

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

4. Collega il cavo dalla porta **LINK (EXTENSION)** della XDJ-XZ all’adattatore. L’Ethernet integrata del Pi serve il nodo Art-Net e l’hotspot serve il dispositivo di controllo. [Manuale XDJ-XZ, collegamenti](https://www.pioneer-dj.de/wp-content/uploads/2024/02/Pioneer-XDJ-XZ-User-Manual.pdf#page=24)

## Primo test in simulazione

1. In **Impostazioni → Rete DMX e DJ Link**, scegli l’adattatore da **Interfaccia di ascolto**. Le porte riservate ad Art-Net e Wi-Fi e gli adattatori USB con un indirizzo assegnato sono disabilitati. Lascia **Dispositivo** su **Automatico** e premi **Salva ricevitore**. Lascia spento **Usa i BPM ricevuti per Music Sync** durante il primo controllo.
2. Sul deck 1 riproduci dalla chiavetta un brano analizzato con rekordbox. Controlla se aumentano i contatori UDP e se compaiono nome, numero dispositivo e BPM effettivi. Sposta il fader del tempo e confronta i valori con il display della console.
3. Ripeti sul deck 2. In automatico il ricevitore resta sul deck con beat regolari. Se arriva anche uno stato che identifica il tempo master, gli dà priorità. Per un confronto ripetibile, imposta esplicitamente `1` o `2`. Se compare soltanto un dispositivo mixer, puoi provarne il numero riportato nella diagnosi.
4. Quando i valori coincidono, attiva **Usa i BPM ricevuti per Music Sync**, salva e verifica la dicitura **DJ LINK** nella barra del BPM. Se i beat cessano, il controller riprende il clock interno.

## Come leggere la diagnosi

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
