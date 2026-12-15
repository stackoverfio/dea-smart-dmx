# Istruzioni per lavorare su Smart DMX

- Mantieni indipendenti UI, accesso SQLite, composizione nel worker e trasporto.
- Conserva avvio in simulazione, blackout esplicito, limiti assoluti e lease ai comandi momentanei.
- Documenta formato e compatibilità di ogni importatore. Marca i profili dimostrativi.
- Prima della consegna esegui `npm run lint`, `npm run build`, `npm run typecheck` e `npm test`.
- Aggiorna roadmap e guida API quando cambia il contratto. Registra separatamente il collaudo fisico.
