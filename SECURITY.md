# Segnalare una vulnerabilità

Non aprire una issue pubblica per problemi di sicurezza, per esempio accesso senza credenziali, esecuzione di comandi sul Raspberry o aggiornamenti manomessi. Usa la [segnalazione privata di GitHub](https://github.com/stackoverfio/dea-smart-dmx/security/advisories/new).

Viene supportata solo l’ultima versione pubblicata. Le misure di sicurezza operative sulle uscite luminose sono descritte in [SAFETY.md](SAFETY.md).

## Aggiornamento da file

Chi ha effettuato l’accesso all’app può installare un pacchetto caricato da file, che l’aggiornatore esegue come root. Il controllo SHA-256 con il file `.sha256` protegge da download corrotti o incompleti, non da un pacchetto modificato insieme al suo `.sha256`. Scarica i due file solo dalla pagina delle release ufficiali e proteggi l’accesso con una password personale. Una firma delle release è prevista come miglioramento.

## Schermo locale (kiosk)

Il monitor collegato al Raspberry accede senza password tramite `/kiosk`. L’accesso vale solo per connessioni da `127.0.0.1` con host `127.0.0.1` o `localhost` e con il token in `/etc/smart-dmx/kiosk-token`, leggibile solo dal controller e dall’utente `smart-dmx-kiosk`. Il token viene creato da `smart-dmx-kiosk installa` e cancellato da `smart-dmx-kiosk rimuovi`; senza il file l’accesso automatico è spento. Ogni nuovo avvio del browser sostituisce la sessione precedente dello schermo locale, che si può disconnettere da Impostazioni → Dispositivi.
