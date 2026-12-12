# M09.3c · Terminale e rilascio Private Beta

[Esiti del collaudo](invite-review.md) · [Procedura staging](invite-staging.md)

## Associazione locale sul Mac

| Ambiente | Project Reference | Site URL |
|---|---|---|
| Staging, predefinito | `vctbkzcfywcumdiugkpj` | `https://tobacodex-staging.netlify.app` |
| Produzione, solo con `--production` | `fyeoqprbwhtaqrjlszgf` | `https://tobacodex.netlify.app` |

1. Dal repository verificato sul Mac usa Node 24 LTS, esegui `npm ci` e
   `node --import tsx --test tests/invite.test.ts`. I test usano chiavi e rete
   simulate. Usa una sessione privata di Terminale senza debug o registrazione.
2. Una volta per progetto verifica nel pannello Supabase **il riferimento esatto**
   e apri solo la relativa sezione API Keys. Non tenere aperti i due progetti
   insieme. Le chiavi opache non identificano localmente il progetto. Questa
   prima associazione si basa sulla verifica del gestore, senza contattare Auth.
3. Per lo staging esegui `node --import tsx scripts/invite-admin.ts --bind`.
   Digita `ASSOCIA vctbkzcfywcumdiugkpj`. Inserisci la Secret key
   `sb_secret_…` solo nel campo nascosto macOS già usato per gli inviti.
4. Per la produzione, quando autorizzata, usa una chiave diversa e
   `node --import tsx scripts/invite-admin.ts --production --bind`.
   Digita `CONFERMO PRODUZIONE` e poi `ASSOCIA fyeoqprbwhtaqrjlszgf`.
   Controlla che la finestra indichi produzione e il suo riferimento.
5. Le due operazioni terminano senza invio. Non usare file .env, variabili
   VITE, argomenti, chat o log per le chiavi. Evita la cronologia degli
   appunti e svuotali dopo l’uso.

La cartella `~/Library/Application Support/Tobacodex/invites/` contiene solo
`<ref>.sha256` con riferimento pubblico e impronta SHA-256, creato con permessi
0600. Il programma non sovrascrive i file. Rifiuta una chiave già associata
all’altro progetto, un’impronta mancante o diversa all’invio e file scambiati
o illeggibili. L’associazione non dimostra che la chiave sia ancora valida.
Per una rotazione autorizzata sospendi gli invii, verifica nel pannello
la nuova chiave, sposta manualmente solo il file del progetto interessato
fuori dalla cartella e ripeti la sua associazione. Non modificare le impronte
per aggirare un errore. Revoca le chiavi compromesse nel progetto corretto.

## Invio reale dopo autorizzazione

- Staging predefinito con `node --import tsx scripts/invite-admin.ts`.
  Anche `scripts/invite-staging.ts` resta disponibile e rifiuta la produzione.
- Produzione esclusivamente con `node --import tsx scripts/invite-admin.ts --production`.
  Verifica il progetto mostrato, digita `CONFERMO PRODUZIONE`, inserisci
  il destinatario autorizzato e digita `CONFERMO 18+` solo dopo aver raccolto
  la dichiarazione nella versione mostrata. Digita `INVIA fyeoqprbwhtaqrjlszgf`
  e riscrivi esattamente l’email. Solo allora inserisci la chiave di produzione
  nel campo nascosto. **OK avvia l’invio**. Annulla in caso di dubbio.
- Nessun invio automatico dopo un errore. Per timeout o esito incerto controlla
  Users e i log Auth del progetto selezionato prima di riprovare.

## Checklist ordinata di rilascio futuro

Nessuna operazione di rilascio è autorizzata dalla sola presenza di questa guida.

1. [ ] Chiudi la revisione privacy e della PR. Registra il commit approvato,
   il deploy Netlify precedente, le impostazioni Auth, SMTP, redirect e una
   copia del template precedente. Proteggi eventuali segreti fuori dal repository.
   Verifica le opzioni di ripristino e gli account esistenti, inclusi i pendenti.
2. [ ] In staging verifica la nuova associazione locale e l’annullamento prima
   dell’invio. Prova la scadenza naturale con un invito dedicato oltre il TTL
   configurato oppure registra esplicitamente la prova ancora aperta nella
   decisione di rilascio. Il rischio spam è accettato per la Private Beta.
3. [ ] Dopo autorizzazione controlla il progetto di produzione nella tabella,
   le variabili frontend pubbliche, il Site URL, i redirect esatti sotto
   quella stessa origine per /auth/callback e /auth/recovery, il provider
   email, SMTP e il recupero del gestore. Nessuna chiave amministrativa nel sito.
4. [ ] Prima del deploy conferma registrazioni pubbliche e accessi anonimi
   disabilitati, hook 18+ installato e attivo. Verifica il login esistente.
   Se manca un prerequisito, fermati. Questa estensione non richiede migrazioni.
5. [ ] Con autorizzazione al rilascio pubblica solo la revisione approvata.
   Controlla login, recupero PKCE, profilo, isolamento e assenza di signup.
   Verifica che il percorso /auth/invite sia servito direttamente.
6. [ ] Applica solo a Invite user il [template verificato](../supabase/templates/invite.html).
   Verifica che SiteURL sia di produzione e che il frammento TokenHash sia
   intatto. Non cambiare i template di recupero. Associa la chiave di produzione.
7. [ ] Dopo autorizzazione invia un solo invito pilota a un nuovo destinatario
   maggiorenne che abbia fornito la dichiarazione. Controlla Users, metadati,
   recapito, spam, SPF/DKIM/DMARC, primo login, inizializzazione del profilo
   e recupero. Non dedurre gli esiti produttivi da quelli dello staging.
8. [ ] Se tutti i controlli riescono, procedi un destinatario alla volta.
   Se ricompare l’errore di profilo sospendi gli invii e annota i passaggi
   senza dati personali. In caso di accesso a dati altrui interrompi il rilascio.

## Rollback

1. [ ] Sospendi subito gli inviti. Identifica ambiente, revisione e impatto.
   Con esito incerto controlla Users prima di qualsiasi reinvio.
2. [ ] Ripristina il deploy precedente verificato se il frontend è coinvolto.
   Mantieni signup pubblico e accesso anonimo disabilitati e hook attivo,
   anche se una vecchia interfaccia mostra il pulsante di registrazione.
3. [ ] Ripristina soltanto le impostazioni modificate e compatibili con il
   deploy ripristinato, compresi template e SMTP se necessario. Non introdurre
   riferimenti allo staging. Un cambio template non ritira email già inviate.
4. [ ] Conserva utenti, UUID e dati. Identifica gli inviti pendenti e avvisa
   gli interessati di attendere se il deploy non gestisce i link. Per account
   già attivati usa il recupero password. Nessuna cancellazione automatica.
5. [ ] Verifica login, profilo, recupero, isolamento e blocco delle registrazioni.
   Documenta l’esito e riprendi gli inviti solo dopo correzione, nuovo collaudo
   in staging e autorizzazione.
