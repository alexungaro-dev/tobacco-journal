# Eliminazione definitiva dell’account · M09.2

Da **Account → Eliminazione definitiva dell’account** si può esportare prima
il backup M09.1 e poi digitare **ELIMINA** (in inglese **DELETE**) per confermare.
Inserire anche la password attuale per verificare di nuovo l’identità.
L’interfaccia chiude la sessione locale e torna al login solo dopo una risposta
finale di completamento. Le copie scaricate e l’archivio Pipe presente soltanto
nel browser si gestiscono sul dispositivo che li conserva.

## Protocollo e ordine delle operazioni

- L’Edge Function `delete-account` accetta POST con il bearer della sessione
  corrente e il corpo `{"confirm":"delete-account","proof":"<access-token>"}`.
  La prova viene da un accesso con password direttamente a Supabase Auth,
  nell’SDK isolato in memoria. La password resta fuori dalla richiesta Edge.
  La funzione verifica entrambi i JWT e gli utenti correnti con Supabase Auth,
  controlla che i JWT abbiano lo stesso proprietario e `session_id` distinti,
  e richiede nella prova un `amr` firmato con metodo `password` e timestamp
  negli ultimi cinque minuti. `iat` indica l’emissione del JWT e non prova un
  nuovo accesso. L’UUID deriva dall’identità verificata del bearer. Le
  credenziali di servizio rimangono nel runtime della funzione.
- Un marker privato e lock transazionali per UUID bloccano nuove scritture nelle
  tabelle dell’app e nel prefisso Storage dell’utente, dopo aver atteso le
  scritture già entrate nel database. I trigger su Storage controllano anche la
  pubblicazione di un upload in volo. Il comportamento di cleanup del provider
  per questi upload va verificato sullo stack destinato al rilascio.
- Le RPC di servizio inventariano `storage.objects` in lotti da 100 con il
  prefisso esatto `<uuid>/` nel bucket `journal-photos`. L’inventario include
  sottocartelle e file privi di riga `media`. L’Edge Function elimina attraverso
  l’API Storage e registra le conferme. Proprietà incoerente, oggetti dello
  stesso UUID in altri bucket o versioning attivo richiedono verifica operativa.
- Con inventario vuoto e tutti i lotti confermati, una transazione elimina le
  fumate prima dei cataloghi, per evitare aggiornamenti `SET NULL`, e il profilo.
  Le FK rimuovono cataloghi, `media` e ricevute del Diario. La transazione elimina
  i refresh token, quindi fa hard delete di `auth.users`. Le FK di Auth
  rimuovono sessioni e identità. Il marker scompare con l’utente. Il server
  verifica le tabelle applicative e le sessioni prima di confermare. Un JWT già
  emesso può restare formalmente valido fino a scadenza, ma l’account non esiste
  più e i trigger bloccano nuove scritture anche con quel JWT.
- Una risposta `202 pending` fa proseguire il client con richieste limitate.
  Dopo un errore o un’interruzione, la stessa identità può riprendere da Account.
  L’interfaccia richiede di nuovo la password a ogni tentativo manuale e prova a
  revocare soltanto la sessione temporanea al termine. Se la prova scade fra i
  lotti, una nuova verifica permette di riprendere il lavoro salvato.
  Se l’API Storage può aver agito senza fornire la conferma, il lotto resta
  registrato anche a inventario vuoto. L’operatore deve accertare l’esito tramite
  Storage o il provider prima di riconciliare il lotto. La sola assenza delle
  righe SQL non prova che i byte siano stati rimossi. Se la risposta finale va
  persa dopo il commit Auth, il JWT dell’account non autorizza un’altra chiamata.
  L’assistenza può verificare l’esito senza tentare una nuova eliminazione.

L’operazione copre i dati attivi di Auth, database e bucket dell’app. Copie di
backup, log, email, copie locali e oggetti interni al provider indisponibili
tramite API seguono i relativi canali di conservazione. La verifica recente
usa il flusso email/password già supportato da Tobacodex. Per identità prive
di password, usare il canale di assistenza finché esiste un percorso di verifica
adatto al relativo metodo di accesso.

## Installazione dopo approvazione

Usare un progetto Supabase di staging isolato. Verificare che la preview
frontend punti a quel progetto. Le preview che condividono il progetto di
produzione non sono adatte a questa prova. Installare la Supabase CLI ed
eseguire dalla radice del repository:

```sh
# Eseguire supabase init soltanto se manca supabase/config.toml.
supabase init
supabase login
supabase link --project-ref "$TJ_STAGING_PROJECT_REF"
supabase db push --dry-run
```

Verificare il riferimento mostrato dalla CLI e la lista delle migrazioni
pendenti. Sul progetto isolato, dopo approvazione, applicare le migrazioni
verificate, configurare le origini esatte e distribuire la funzione:

```sh
supabase db push
supabase secrets set --project-ref "$TJ_STAGING_PROJECT_REF" \
  TJ_ACCOUNT_DELETION_ORIGINS=https://tobacodex-staging.example
supabase functions deploy delete-account --project-ref "$TJ_STAGING_PROJECT_REF" --no-verify-jwt
```

Sostituire l’origine di esempio con lo schema, host ed eventuale porta
effettivi. Usare una lista separata da virgole per più origini, senza slash
finali, wildcard o percorsi. Aggiungere `http://localhost:5173` soltanto se
necessario per collaudo. `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` sono
fornite alla funzione dal progetto. Il flag disabilita il controllo legacy
al gateway, compatibilmente con le chiavi JWT asimmetriche. La verifica
obbligatoria resta nella funzione tramite Auth. Mantenere queste variabili
lato Edge e configurare la preview con il normale URL e la chiave pubblicabile.

**Aggiornamento M09.3a.** Se la migrazione M09.2 è già installata, basta
ridistribuire la Edge Function e il frontend coordinando il rilascio. M09.3a
non aggiunge migrazioni, permessi SQL o segreti. Distribuire prima la Edge
Function per evitare che una richiesta del nuovo client raggiunga una versione
priva della verifica recente. Il vecchio client riceverà un rifiuto fino
all’aggiornamento. I log non devono registrare bearer, prove o password.

Netlify legge dal repository `X-Content-Type-Options: nosniff`,
`X-Frame-Options: DENY` e `Referrer-Policy: no-referrer`. Non viene introdotta
una CSP. In staging verificare gli header sulle risposte effettive della
home, dei callback Auth e degli asset, quindi riprovare accesso, conferma e
recupero password.

Per una CLI locale con lo stack Supabase già installato, dopo `supabase start`
applicare le migrazioni al database locale con `supabase db reset` **solo su
un database locale usa e getta**. Servire la funzione con
`supabase functions serve delete-account --no-verify-jwt --env-file /tmp/tobacodex-edge.env`
usando un file fuori dal repository con la sola origine locale. Configurare il
frontend per lo stack locale. Il collaudo deve effettuare eliminazioni
esclusivamente su account sintetici autorizzati.

## Controlli prima di abilitare il flusso reale

1. Verificare che il ruolo di migrazione possa creare il trigger su
   `storage.objects` e che la funzione sia l’unico percorso client per le RPC.
   Verificare i grants, le FK di Auth e applicative e le configurazioni del
   bucket, in particolare versioning e policy effettive.
2. Creare due account sintetici con sessioni su più dispositivi, schede,
   fumate collegate e ricevute. Caricare foto attive, file senza `media` e
   oggetti annidati. Provare JWT assente, scaduto, malfirmato e richiesta del
   secondo account con un ID aggiuntivo. Accertarsi che questi casi si fermino
   prima del marker e che il secondo account rimanga intatto.
   Provare anche prova assente, scaduta, ottenuta con altro metodo o account, e
   proof emessa dalla stessa sessione del bearer. Verificare che un refresh non
   aggiorni il timestamp della password e che una password errata non crei un
   marker. Dopo un errore Storage, verificare la ripresa con una nuova prova.
3. Provare upload simultanei, più di un lotto e un’interruzione prima e dopo
   la risposta Storage. Verificare il ripristino dalla stessa identità, la
   gestione di un lotto con esito incerto e la conferma di rimozione fisica
   tramite API e strumenti del provider. Non eliminare righe direttamente da
   `storage.objects` e non sbloccare un marker dopo una rimozione parziale.
4. Verificare che l’utente rimosso non possa rinnovare la sessione né scrivere
   con un vecchio access token. Controllare le tabelle, i file, eventuali limiti
   di timeout e il ritorno al login. Ricontrollare tutti i dati e l’accesso del
   secondo account.
5. Concordare procedura di supporto, conservazione dei log e backup, eventuale
   riapplicazione delle eliminazioni dopo un ripristino e verifica delle
   conferme perdute prima di aprire il flusso agli utenti reali.

## Verifiche nel repository

```sh
npm run typecheck
npm run build
npm test
npm run test:e2e -- --workers=3
bash supabase/tests/run-local.sh
bash supabase/tests/run-auth-local.sh
deno check --no-lock --node-modules-dir=none supabase/functions/delete-account/index.ts
```

I test unitari esercitano l’handler con autenticazione e Storage simulati,
inclusi JWT sintetici, isolamento e conferme perdute. Chromium verifica
conferma bilingue, ripresa, mancato logout su errore e logout su completamento
con API simulate. PostgreSQL verifica il blocco delle scritture, le dipendenze
e l’isolamento. Il runner Auth usa GoTrue locale con account sintetici.
Lo Storage fisico e l’Edge Function installata su Supabase restano oggetto
del collaudo isolato descritto sopra.
