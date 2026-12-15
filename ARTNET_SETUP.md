# Configurazione Art-Net

1. Collega l'interfaccia Art-Net/DMX alla LAN cablata del server e configura subnet e routing sul sistema operativo.
2. In **Patch** assegna il Port-Address Art-Net 0–32767 e indirizzi DMX 1–512. Un produttore può visualizzare gli universi con un indice diverso.
3. In **Impostazioni → Art-Net** premi **Cerca nodi Art-Net**. La ricerca dura circa tre secondi e funziona anche in simulazione. Invia ArtPoll sul broadcast configurato se corrisponde a una subnet locale, altrimenti usa i broadcast IPv4 direttamente collegati. L'interfaccia DHCP `sdmx-update` resta esclusa. Scegli **Usa indirizzo** nella riga del nodo e premi **Salva impostazioni** per salvare IP e broadcast nello show attivo. Puoi anche inserire a mano i due indirizzi e impostare il refresh (default 40 Hz).
4. Aggiungi i fari al patch dal catalogo o importa i profili mancanti. Verifica shutter, valori di riposo, dimmer, Pan/Tilt e canali speciali a basso livello su un banco di prova.
5. Con il patch reale caricato, tocca **Art-Net → Spento** in fondo alla barra laterale e conferma l'accensione. La trasmissione parte in blackout. Confronta gli slot nel Monitor DMX e verifica lo stato del nodo. Per tornare in simulazione, tocca **Art-Net → Acceso** e conferma lo spegnimento.

`ArtDmx` viene inviato in UDP sulla porta 6454, con 512 slot, versione protocollo 14 e sequence da 1 a 255. L’unicast standard invia solo agli universi dichiarati dal nodo con l’IP configurato. Broadcast e unicast manuale senza discovery sono opzioni esplicite di interoperabilità per nodi legacy. `ArtPoll` viene inviato ogni circa 3 secondi sul broadcast configurato; i nodi scadono dopo 10 secondi. Il contatore di invio UDP è distinto dalle risposte `ArtPollReply`. Il controller usa una destinazione comune e filtra gli universi in base alle sottoscrizioni ArtPollReply, salvo override legacy.

Poiché il socket locale occupa UDP/6454, chiudi altri controller che usano la stessa porta prima di armare. Nel Monitor DMX trovi frequenza misurata, ritardi del worker, errori UDP e nodi rilevati. [Specifica ufficiale Art-Net 4](https://art-net.org.uk/downloads/art-net.pdf)
