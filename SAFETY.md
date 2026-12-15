# Sicurezza operativa

Ad ogni avvio il controller entra in modalità simulazione con blackout. L'armamento Live è esplicito e mantiene il blackout. I comandi per fumo, strobe, flash e preview non vengono memorizzati. La rimappatura del patch, i profili, i limiti assoluti e la configurazione di rete sono bloccati mentre trasmette.

## Comportamento delle uscite

- Blackout spegne i dimmer, chiude gli shutter con range dichiarato e spegne gli emettitori controllabili. Ferma fumo, flash e strobe. Pan/Tilt può continuare a muoversi a fascio spento.
- **Impostazioni → Sicurezza → Limiti fumo** gestisce durata massima e pausa minima tra erogazioni. Anche con i limiti disattivati l'erogazione continua si ferma dopo **Durata massima con limiti disattivati** (20 s di default, da 5 a 120 s, bloccata mentre trasmette): per ripartire si rilascia e si ripreme. L'opzione è attiva per impostazione iniziale e si salva per show. Il fumo resta un comando manuale a pressione, autorizzato al solo client proprietario. Rilascio, blackout, chiusura del WebSocket o mancato rinnovo entro 650 ms interrompono l’uscita. Il riavvio parte con il fumo inattivo.
- Il profilo macchina del fumo incluso usa la modalità **1CH**. Il pulsante Fumo e la barra spaziatrice seguono gli stessi limiti e il rilascio interrompe l’erogazione. Se il profilo è marcato da verificare, il canale rimane a zero in Art-Net.
- Strobe disabilitato di default, momentaneo e limitato dal range di fixture configurato. La percentuale imposta un valore nel range DMX. La frequenza fisica va verificata sul manuale e misurata sul dispositivo.
- In calibrazione la luce di prova è bianca con dimmer al 50%. Identify da Patch e Stage usa il 14%. Master e blackout restano prioritari. I limiti e la velocità Pan/Tilt sono software. Verificare su ogni testa la meccanica, il range effettivo e la puntatura.
- La preview dei valori raw è in simulazione. Pan/Tilt segue l'editor; fumo, strobe, shutter e funzioni speciali restano gestiti dagli specifici percorsi.
- Il controllo di calibrazione sostituisce i canali dello show per una sola testa. In calibrazione la testa resta spenta a meno che sia attivo Identify. Il blackout ha precedenza e spegne Identify. Il controllo termina quando si cambia faro o pagina, si preme **Riprendi show**, si perde la connessione o scade il rinnovo.
- All'arresto ordinato il worker tenta di inviare un frame sicuro. Crash, perdita di alimentazione o scollegamento possono impedire l'invio. Un nodo può mantenere l'ultimo frame, effettuare un fade o andare in blackout secondo la propria configurazione. Configura e verifica il comportamento “DMX loss” direttamente sul nodo e sugli apparecchi.

## Accesso e dati

L'accesso richiede la chiave locale e una sessione autenticata. Mantieni il server su LAN dedicata. Con HTTP in LAN il traffico non è cifrato. Configura HTTPS con certificato attendibile sugli iPad per proteggere le credenziali e usare la PWA. L'app applica un limite ai tentativi su ciascun IP. I backup JSON non includono la chiave o le sessioni.
- All'uscita da Live, allo spegnimento e a fine prova del wizard il frame sicuro viene ripetuto per 300 ms, così un singolo pacchetto UDP perso non lascia il nodo sull'ultimo frame.
- Un errore interno del motore porta l'uscita in blackout di sicurezza e la trasmissione continua. L'interfaccia lo segnala e il blackout va tolto a mano per riprendere.
