# M09.3c · Invito di prova da macOS

Il comando invite-staging.ts crea un invito reale solo sul progetto Supabase di staging
`vctbkzcfywcumdiugkpj`. Non legge file .env e non accetta un altro progetto.
È ora necessaria l’associazione locale della chiave. La seconda fase verifica
anche l’attivazione e il primo login. Le operazioni seguenti spettano al gestore
e riguardano esclusivamente lo staging.

## Preparazione manuale della seconda fase

1. Conserva una copia del template **Invite user** attuale e delle impostazioni URL.
   Verifica che il deploy privato dello staging includa il commit della fase 2 e
   che le variabili Vite puntino allo staging. Non usare il sito di produzione.
2. In Authentication → URL Configuration verifica Site URL
   `https://tobacodex-staging.netlify.app` senza slash finale. Mantieni i redirect
   esatti per `/auth/callback` e `/auth/recovery` su questa origine. L’invito
   punta direttamente alla SPA, quindi non richiede un redirect Supabase né
   wildcard. Se si usa un elenco di percorsi consentiti sul sito, includere
   `/auth/invite`. Non cambiare i template PKCE.
3. Controlla che Email sia abilitato, le nuove registrazioni e gli accessi
   anonimi siano disabilitati, il Before User Created Hook sia attivo e Gmail
   SMTP sia funzionante. Mantieni l’hook e il blocco signup anche in caso di errore.
4. In Authentication → Email Templates modifica **solo Invite user**.
   Copia tutto il contenuto **raw** di [invite.html](../supabase/templates/invite.html)
   nell’editor HTML. Oggetto suggerito `Tobacodex · Invito personale / Personal invitation`.
   Salva e riapri il template. Controlla che il pulsante mantenga esattamente
   `{{ .SiteURL }}/auth/invite#token_hash={{ .TokenHash }}&amp;type=invite`.
   Il secondo link punta a `{{ .SiteURL }}` senza token. Disattiva eventuale
   riscrittura dei link nelle impostazioni del mittente. Non aggiungere tracking.
   Vedi [collaudo e recapito IT/EN](invite-review.md).
5. Verifica con un link sintetico come
   `/auth/invite#token_hash=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&type=invite`
   che il sito privato serva la pagina anche con navigazione diretta.
   Non inviare il modulo. Se la protezione del sito perde il frammento, accedi
   prima allo staging e riapri il collegamento in quella finestra.
6. Lascia chiuso il vecchio invito. Le email già spedite non cambiano.
   Per provare il nuovo template usa un nuovo indirizzo di test autorizzato.

Il frammento dopo # non arriva ai log HTTP del sito. La pagina lo rimuove
dalla barra degli indirizzi e lo conserva in memoria. Non inoltrare il link.
Il caricamento, anche da parte di uno scanner, non invia il codice a Supabase.
Un refresh richiede la riapertura del link originale. La verifica avviene solo
all’invio del modulo valido. Non usare `{{ .ConfirmationURL }}` in questo template.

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

3. Prima del primo uso esegui [l’associazione di staging](invite-release.md)
   con `node --import tsx scripts/invite-staging.ts --bind`. Poi avvia il comando senza argomenti, senza debug e senza registrare la sessione.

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

## Collaudo e criteri di esito

1. Controlla Authentication → Users e i metadati
   `age_declaration: {"affirmed":true,"version":"2026-12-03-v1"}`.
   Controlla anche lo spam. Se l’invio ha esito incerto verifica Users e i log
   Auth prima di riprovare.
2. Apri il nuovo link con una sessione staging già attiva. Invia il modulo con
   dati validi e verifica il blocco, senza logout né cambio di account.
3. Riapri il link in una finestra privata senza sessioni Supabase. Controlla
   IT/EN, privacy e disclaimer. Verifica che l’URL diventi `/auth/invite`.
   Prova password corta, conferma diversa e casella 18+ non selezionata.
   Nessuno di questi tentativi deve consumare il token.
4. Conferma la dichiarazione e invia una password personale di almeno 12 caratteri.
   Verifica il messaggio di successo, poi seleziona Accedi. Prima del login
   non deve apparire la Dashboard. Riapri il link senza sessione e prova a
   inviare di nuovo il modulo. Deve risultare inutilizzabile. Verifica anche
   un link alterato e, quando disponibile, uno scaduto.
5. Accedi con la password scelta e verifica profilo e isolamento dei cataloghi.
   Verifica login, logout e recupero PKCE nello stesso browser anche con un account
   esistente. Controlla che manchi la registrazione pubblica e che il blocco
   Supabase resti attivo. Non usare password reali di altri account per le prove.
6. Se la verifica riesce ma il salvataggio si interrompe, il token può essere
   già consumato. Prova Recupera password, poi contatta il gestore. La verifica
   genera una sessione temporanea in memoria, separata da quella dell’app.
   La chiusura locale viene richiesta anche in caso di errore. Non è garantita
   in caso di rete assente. La riconferma 18+ nel form non modifica i metadati
   e non sostituisce la dichiarazione preventiva verificata dall’hook.
7. Se il flusso non funziona, sospendi gli inviti, conserva gli account e
   ripristina il template precedente se necessario. Non inviare altri inviti
   finché il problema non è risolto. Riporta solo l’esito, senza dati personali,
   password, token, link o log grezzi.
