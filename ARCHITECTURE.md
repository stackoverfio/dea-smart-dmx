# Architettura

Un processo serve SPA, API REST e WebSocket autenticato. SQLite usa migrazioni numerate, WAL e transazioni. L'app HTTP possiede progetti, profili globali e revisioni. Un worker separato possiede il clock monotono, i temporizzatori di sicurezza, la composizione e il trasporto UDP. I browser ricevono snapshot decimati con telemetria del frame effettivo. Il worker continua senza browser.

## Interfacce

- Configurazione persistente → worker come snapshot già validato. L'ID progetto distingue i cambi di location.
- Comando live → worker come messaggio seriale. Il worker conferma il risultato.
- Motore → array DMX di 512 slot per universo, visualizzazione logica per apparecchio, clock, rete.
- Trasporto → ArtDmx e ArtPoll in modalità Live. La prova di discovery è un ArtPollReply riconosciuto.
- Coordinate fisiche normalizzate [0,1] per asse. Coordinate creative [-1,1]. Le zone risiedono nella patch e i profili sono globali.

## Piano e ordine

1. Fixture, modello, convalida, database e trasporto.
2. Mapping, transizioni, render e calibrazione grafica.
3. Controllo live, clock, Smart Show, preset, layout e diagnostica.
4. Deployment, verifiche e roadmap per i protocolli dipendenti dall'hardware.


## Precedenze di rendering

1. Il progetto fornisce patch, gruppi, zone e layer base. Il clock produce beat e fase. Lo Smart Show propone colore, movimento e dimmer nelle componenti sbloccate.
2. Un override manuale sostituisce un solo layer. Per una fixture in più gruppi prevale il comando più recente per quel layer. Un comando globale sostituisce i precedenti override specifici dello stesso layer. I preset inviano gli stessi comandi dei layer manuali, con durata di transizione. Il gioco A/B usa il clock e prevale sul solo layer colore per le fixture coinvolte. Se una fixture è in entrambi i gruppi, prevale A. L'arresto del gioco riporta ciascuna fixture al layer colore precedente.
3. Il dimmer compone il risultato con il master globale e il livello minimo tra i gruppi di appartenenza. Flash, Identify e strobe hanno controlli momentanei. Un comando raw in simulazione può sostituire i canali consentiti entro il range del profilo.
4. Blackout ha priorità sulle uscite luminose e cancella le richieste momentanee. Il motion mapping applica limiti e slew dopo la composizione e arrotonda verso un valore DMX rappresentabile entro i limiti assoluti.
