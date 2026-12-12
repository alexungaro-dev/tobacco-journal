# Private Beta · Checklist tecnica di rilascio

Da eseguire sulla revisione autorizzata. [Stato delle decisioni M11](privacy-release-checklist.md) separato da questa procedura.

## Preparazione

1. [ ] Annotare SHA di main e delle PR #17 e #19, ID del deploy precedente e configurazione da ripristinare. Controllare i trigger di pubblicazione automatica prima di integrare le PR. Evitare un deploy intermedio.
2. [ ] Dopo autorizzazione integrare #17 prima di #19. Verificare che il README conservi i riferimenti agli inviti e a [M10](m10-backup-recovery.md). Annotare lo SHA combinato.
3. [ ] Sullo SHA combinato eseguire con Node 24 `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e -- --workers=3` e `npm audit`. Verificare i risultati prima della distribuzione.
4. [ ] In staging verificare le pagine IT/EN di guida, informativa e disclaimer da mobile e desktop, il link email e il menu Account. Controllare login, recupero PKCE, assenza del signup e rifiuto lato Auth. Completare la prova di scadenza naturale con un invito sintetico di staging già autorizzato.
5. [ ] Verificare isolamento con due account di test, primo login e profilo, export JSON con foto, cancellazione e revoca delle sessioni solo su account sacrificabili di staging. Riprovare con un’altra sessione aperta se ricompare l’errore di inizializzazione del profilo.
6. [ ] Prima della pubblicazione eseguire e verificare la copia straordinaria cifrata M10, il secondo supporto e la disponibilità separata della passphrase. Registrare SHA, checksum, esito e scadenza.

## Pubblicazione autorizzata

7. [ ] Controllare il progetto produttivo `fyeoqprbwhtaqrjlszgf` e il sito `https://tobacodex.netlify.app`. Escludere riferimenti allo staging, segreti nel frontend e redirect incrociati. Verificare SMTP, hook 18+, signup chiuso, accesso anonimo disabilitato e callback di recupero.
8. [ ] Pubblicare solo lo SHA verificato. Controllare il fallback SPA su `/auth/invite`, il login del gestore, la Dashboard, il profilo e il recupero. Verificare il template Invite user con frammento TokenHash e login permanente. Nessuna migrazione per M11.
9. [ ] Verificare l’associazione locale della chiave di produzione con la CLI di #17. Solo dopo autorizzazione agli inviti, provare un singolo invito, controllare recapito e spam, attivazione, riuso rifiutato, login e isolamento. Contare utenti e inviti pendenti per non superare quattro persone.

## Rollback

10. [ ] In caso di regressione sospendere gli inviti, annotare SHA e sintomi senza token o dati personali. Se necessario ripristinare il deploy precedente e le sole impostazioni interessate. Mantenere signup chiuso, hook attivo e separazione degli ambienti.
11. [ ] Verificare login, recupero, profilo, isolamento e inviti pendenti. Il ripristino del template non ritira le email già inviate. Preservare account e dati.
12. [ ] Non ripristinare il database per un problema del frontend. Se occorre recuperare dati, applicare M10. Se le cancellazioni successive alla copia non sono verificabili, vietare il ripristino e lasciare la copia cifrata in quarantena.
