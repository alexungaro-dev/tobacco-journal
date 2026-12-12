# M09.3c · Invito di prova da macOS

Il comando crea un invito reale solo sul progetto Supabase di staging
`vctbkzcfywcumdiugkpj`. Non legge file .env e non accetta un altro progetto.
Usa il template e il Site URL già configurati in Supabase. La pagina di
attivazione non è ancora disponibile. Lo scopo è verificare hook e consegna.

## Prima della prova

1. Nel pannello Supabase verifica il Project Reference indicato sopra e il
   Site URL `https://tobacodex-staging.netlify.app`. Se non coincidono, fermati.
   Lascia le registrazioni pubbliche disabilitate e il Before User Created Hook attivo.
2. Scegli un indirizzo autorizzato per il test, assente da Authentication → Users.
   Per un account già presente l'hook di creazione potrebbe non essere eseguito.
3. Raccogli dall'interessato la dichiarazione esplicita nella versione
   `2026-12-03-v1` riportata sotto. Senza questa conferma non procedere.

> Dichiaro di avere almeno 18 anni e di soddisfare i requisiti di età previsti dalla normativa applicabile nel mio Paese.

## Esecuzione

1. Apri Terminale sul Mac nella cartella del repository con i file del branch
   `feature/m09-invite-only`. Usa Node 24 LTS oppure Node 22.12+.
2. Installa le dipendenze ed esegui il test locale senza invii.

   ```sh
   npm ci
   node --import tsx --test tests/invite.test.ts
   ```

3. Avvia il comando senza argomenti, senza debug e senza registrare la sessione.

   ```sh
   node --import tsx scripts/invite-staging.ts
   ```

4. Controlla l'URL mostrato e inserisci l'email. Il comando accetta indirizzi
   ASCII comuni. Scrivi esattamente `CONFERMO 18+` solo dopo aver verificato
   la dichiarazione. Ricontrolla email e progetto, poi scrivi
   `INVIA vctbkzcfywcumdiugkpj`. Una risposta diversa annulla l'operazione.
5. Solo nella finestra macOS con campo nascosto inserisci la **Secret key**
   (`sb_secret_…`) dello staging da Project Settings → API Keys. Non usare
   la chiave pubblicabile, il JWT legacy service_role o credenziali di produzione.
   Non incollare la chiave nel terminale, in chat, in file o in comandi.
   Evita gestori di cronologia degli appunti e svuota gli appunti dopo l'uso.
   Annulla per interrompere oppure premi OK per inviare subito.

## Verifica e arresto

1. Controlla che Supabase abbia accettato la richiesta e che in Authentication
   → Users compaia il nuovo invito. Nei metadati utente verifica
   `age_declaration: {"affirmed":true,"version":"2026-12-03-v1"}`.
2. Verifica la ricezione, anche nello spam. **Non aprire il link di attivazione.**
   L'accettazione dell'API da sola non conferma la consegna.
3. In caso di errore o timeout controlla prima Users e i log Auth nello staging.
   Non ripetere alla cieca, non disabilitare l'hook e non riaprire le registrazioni.
4. Comunica soltanto l'esito del comando, la presenza dell'utente, la corrispondenza
   dei metadati e la ricezione. Non condividere indirizzi, link, token o log grezzi.
