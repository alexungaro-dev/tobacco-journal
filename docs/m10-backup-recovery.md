# M10 · Backup amministrativo e recupero di Tobacodex

## Decisione per la beta

**M10 chiusa per la Private Beta gratuita, limitata a quattro utenti.** Il titolare accetta per questa fase il rischio residuo di non avere collaudato il ripristino integrato dell'intero stack Supabase. Il [verbale dei collaudi](#evidenza-m10) distingue le verifiche di backup dalle prove di ripristino dei singoli componenti. L'accettazione non autorizza alcuna deroga al [blocco privacy](#blocco-privacy-obbligatorio).

Con una copia manuale riuscita ogni settimana si possono perdere fino a sette giorni di modifiche (RPO nominale). Un turno saltato o un archivio inutilizzabile aumentano la perdita possibile. Nessun recupero puntuale tra due copie. Il tempo di ripristino completo (RTO) resta da misurare. Il Mac personale, il supporto separato e la disponibilità delle passphrase restano dipendenze operative.

**Prima di una futura commercializzazione**, rivalutare l'intera infrastruttura di backup e Disaster Recovery con servizi professionali indipendenti dal Mac personale. Riesaminare frequenza e conservazione, gestione delle chiavi, continuità delle cancellazioni, obiettivi RPO/RTO e prove periodiche di ripristino dell'intero stack. La decisione della beta non si estende al servizio commerciale.

| Sorgente | Project ref fisso | Origine da ricostruire |
|---|---|---|
| staging, predefinita | vctbkzcfywcumdiugkpj | https://tobacodex-staging.netlify.app |
| produzione, conferma obbligatoria | fyeoqprbwhtaqrjlszgf | https://tobacodex.netlify.app |

Ho consultato il 12 dicembre 2026 [Database Backups](https://supabase.com/docs/guides/platform/backups) e [Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) attraverso i rispettivi [sorgenti](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/platform/backups.mdx) [ufficiali](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/platform/migrating-within-supabase/backup-restore.mdx). Il sito diretto rispondeva 403. Il piano Free richiede copie esterne. Il dump DB esclude i byte Storage. Le personalizzazioni negli schemi gestiti richiedono un passaggio separato.

La CLI 3.6.0 espone `db dump --remote`, `--role-only`, `--data-only`, `--use-copy` e `--schema`. Verificati versione e help, senza collegare progetti. Per evitare URL con password in argv e selezionare precisamente le tabelle Auth usiamo direttamente pg_dump e psql. Non serve supabase link. Nessun comando di ripristino remoto.

## Ripetere i collaudi sintetici su Mac

1. Attivare FileVault. Usare un utente normale, un Terminale privato senza registrazione, Git, Node 24 LTS, Homebrew e un checkout pulito. Nessuna variabile di progetto è necessaria. Non eseguire con sudo o tracing.
2. Installare gli strumenti gratuiti. L'esempio usa PostgreSQL 17 come i test del repository. Per il server ospitato controllare prima la major nel dashboard e usare client aggiornati della stessa major. Non serve avviare un servizio Homebrew.

```sh
brew install age postgresql@17
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
node -v
supabase --version
age --version
pg_dump --version
psql --version
git status --short
node --test admin/m10/*.test.mjs
M10_FULL=1 node --max-old-space-size=80 --test admin/m10/streaming.test.mjs
M10_INTERACTIVE=1 node admin/m10/recovery.test.mjs
```

3. Nella prova interattiva scegliere una passphrase di prova non vuota, confermarla e reinserirla per verifica ed estrazione. Alla richiesta digitare ESTRAGGO. La copia sintetica marcata staging con revisione fittizia resta nella directory usa e getta. Attendere il completamento senza errori. La prova M10_FULL scrive circa 3 GiB temporanei sul volume di /tmp. Riservare almeno 4 GiB liberi prima di avviarla. Il test inizializza PostgreSQL su socket privato senza TCP, applica tutte le migrazioni sopra contratti Auth/Storage minimi e usa due UUID. Verifica confronto dei dump, contenuto COPY, cifratura, corruzione, foto mancante, orfana, troncata, proprietario errato, variazione della sorgente, RLS su catalogo e foto, blocco e conclusione della cancellazione. Il file PNG recuperato deve coincidere byte per byte.
4. Per un login reale locale usare un motore Docker locale gratuito, ad esempio Colima con Docker CLI. Controllare che il contesto sia locale. Servono Internet solo per scaricare le immagini fissate per digest e spazio per i container temporanei.

```sh
brew install colima docker
colima start
docker context show
bash admin/m10/auth-local.sh
```

Il test crea due database vuoti in un container isolato senza porte pubblicate. GoTrue 2.199.0 registra un account sintetico nel primo. Il test trasferisce soltanto utenti e identità nel secondo con pg_dump, controlla l'assenza di sessioni e ripete il login con la stessa password, UUID e dichiarazione 18+. Attendere PASS. Questo verifica la compatibilità a parità di versione. Non dimostra che un futuro schema ospitato sia identico.

5. Controllo negativo facoltativo del comando di produzione. Avviare `node admin/m10/backup.mjs --production`, digitare ANNULLA. Deve uscire con errore prima delle credenziali e della rete. Non fornire dati reali durante il collaudo.

## Esecuzione operativa successiva

- Pianificare una finestra senza scritture, upload, registrazioni, refresh, cancellazioni o migrazioni. Non cambiare configurazioni remote. Usare il checkout esatto della release. La revisione locale non prova quale commit sia distribuito.
- Verificare IPv6 verso db.<ref>.supabase.co sulla 5432 e HTTPS verso <ref>.supabase.co. Scaricare la CA del progetto dal dashboard, verificare la provenienza e tenere il file fuori da Git. È supportata la connessione diretta TLS verify-full. Una rete solo IPv4 senza accesso diretto blocca il backup. Non disabilitare TLS e non sostituire l'host con un endpoint arbitrario.
- Preparare la password di postgres e una chiave server del medesimo progetto, sb_secret_ o JWT legacy service_role. Sono credenziali potenti. Non usarle in Vite, nella cronologia, in un URL, in chat o su GitHub. I prompt senza eco richiedono nell'ordine percorso assoluto CA senza virgolette, chiave e password. Per age usare una passphrase lunga, casuale e non vuota custodita separatamente e disponibile per il recupero. Non premere Invio a vuoto, perché age può mostrare una passphrase generata.
- Dalla radice del checkout eseguire **uno solo** dei comandi seguenti. Iniziare dallo staging.

```sh
node admin/m10/backup.mjs
```

Solo per un'operazione di produzione autorizzata separatamente, usare `node admin/m10/backup.mjs --production` e digitare esattamente `PRODUZIONE fyeoqprbwhtaqrjlszgf` al prompt iniziale. Non ci sono parametri per URL, password o destinazioni di restore.

La directory privata ~/Tobacodex-Backups deve essere locale, non sincronizzata, esclusa da indicizzazione e copie generiche. Il programma usa una sottodirectory .partial- casuale 0700 e un pgpass temporaneo 0600 per libpq. Rimuove pgpass alla fine della scrittura cifrata, prima della verifica e pulisce all'uscita normale, sugli errori gestiti e sui segnali comuni. Dopo crash, SIGKILL o perdita di alimentazione controllare subito eventuali residui privati, rimuoverli in sicurezza e ruotare le credenziali se esposte. Non copiare mai l'intera directory durante un'esecuzione.

Attendere **Verificato**, codice 0 e conteggi plausibili. Solo dopo decifratura, verifica e confronto integrale appare il file finale ambiente-UTC.v2.age, tramite hard link senza sovrascrittura. In caso di errore conservare l'ultima copia valida. Controllare tool, rete, CA, privilegi, versione, spazio, inventario e attività concorrente. Non correggere automaticamente righe o file orfani. Una cancellazione in corso con foto già rimosse può bloccare la copia finché non è completata.

```sh
node admin/m10/backup.mjs verify "$HOME/Tobacodex-Backups/NOME.v2.age"
shasum -a 256 "$HOME/Tobacodex-Backups/NOME.v2.age"
```

## Politica operativa della Private Beta

- Eseguire un backup manuale ogni settimana. Conservare le ultime quattro copie settimanali verificate. Se un turno fallisce, conservare le copie valide e ripetere il backup dopo la diagnosi.
- Prima di ogni rilascio importante creare una copia aggiuntiva e annotare nella scheda privata il rilascio e la data di scadenza. Gestire la scadenza separatamente dalla rotazione settimanale.
- Per ogni backup trasferire il solo file cifrato su un supporto separato, verificarlo nuovamente offline e confrontare SHA-256 con quello dell'originale. Conservare la passphrase separatamente. La verifica del file sul Mac da sola non attesta la leggibilità del secondo supporto.
- Registrare nella scheda privata data, ambiente, conteggi, revisione, operatore, checksum e risultato delle verifiche. Il checksum da solo non autentica la provenienza. Riesaminare manualmente tutte le copie alla scadenza, anche quelle offline. Nessuna cancellazione automatica e nessun servizio aggiuntivo a pagamento.

## Contenuto e limiti del formato 2

age cifra e autentica un flusso di blocchi binari. Ogni blocco contiene un tipo ASCII, una lunghezza uint32 big-endian e i byte del contenuto. Ordine obbligatorio per la versione 2: inventario I, schema S, dati D, zero o più sequenze di metadati P, blocchi binari B e ricevuta F, infine un solo manifest M. Nessuna codifica Base64 delle foto. La verifica offline non contatta il progetto. La v2 rifiuta il prototipo JSON v1. Per eventuali copie di prova v1 usare separatamente il verificatore del commit 52ca342 in quarantena, senza sostituire gli originali. L'estrazione produce i seguenti file.

| Elemento | Copertura |
|---|---|
| manifest.json | Formato, sorgente, ref, UTC di inizio, commit, record per tabella, numero foto, SHA-256 di schema, dati, inventario e dei due indici NDJSON completi, inclusi i terminatori LF |
| schema.sql | DDL pg_dump degli schemi public e tj_private, proprietari, ACL, policy, trigger, funzioni di inventario, registrazione, hook 18+ e cancellazione |
| data.sql | COPY di auth.users e auth.identities, profiles, pipes, tobaccos, cigars, smoking_sessions, smoking_session_receipts, media e tj_private.account_deletions con awaiting_storage |
| inventory.json | Versione server, estensioni, ruoli visibili tramite pg_roles, appartenenze, policy, trigger su auth.users e storage.objects, bucket journal-photos e conteggi |
| links.ndjson | Una coppia media e oggetto Storage per riga in ordine di percorso, con proprietario e riferimenti alle entità |
| files.ndjson | Una ricevuta per foto con indice da zero, percorso, numero di byte e SHA-256 |
| 0.bin, 1.bin, … | Originali in ordine files.ndjson, senza interpretare i percorsi remoti come nomi locali |

La dichiarazione 18+ è in raw_user_meta_data se presente. Non inventare attestazioni per account storici. Gli hash encrypted_password sono dati sensibili. Anche token transitori possono essere presenti nelle colonne di auth.users. Esclusi sessioni, refresh token, MFA, audit, flussi OAuth, tabelle di sistema e cronologia delle migrazioni. Non è un clone universale di Supabase. Se si attivano nuovi provider o MFA, rivalutare il perimetro prima del rilascio. Non riattivare link o token precedenti.

Il programma usa transazioni di lettura, pg_dump e GET HTTPS senza redirect. Non esegue mutazioni applicative. Possono restare log di accesso del provider. Confronta inventari e due dump attorno ai download, riutilizzando per ciascuna coppia di dump un delimitatore psql casuale generato per la singola esecuzione (pg_dump aggiornato con --restrict-key, verificato con 17.12). Controlla conteggi COPY, corrispondenza uno a uno, prefisso UUID, proprietario se valorizzato, MIME e dimensioni. Il server può cambiare tra letture, anche tornare allo stato iniziale. Nessuno snapshot atomico tra DB e Storage. Il digest certifica i byte ricevuti, non prova che l'originale fosse sano. Il download degli oggetti è lineare e ripetere la copia consuma traffico Free. Controllare le quote prima di iniziare.

### Capacità e risorse

Nessun limite aggregato di 32 o 64 MiB. Il riferimento del [piano Free](https://supabase.com/pricing) è 500 MB di database per progetto e 1 GB di file Storage. Il formato copre questi volumi. La dimensione logica di pg_dump può superare quella del DB. Il limite di 3 MiB **per originale** resta quello della migrazione e del bucket. Ogni blocco ha un limite difensivo di 16 MiB, inclusi il catalogo amministrativo generale e la singola coppia di metadati. SQL e foto attraversano più blocchi. Le associazioni vengono lette con cursore psql in gruppi di 64 righe. I contatori COPY non accumulano le righe SQL. I controlli comprendono anche il secondo passaggio sulle associazioni e gli stati di uscita di pg_dump, psql e age.

Il backup scrive solo il flusso cifrato su disco, oltre al pgpass temporaneo. La verifica legge a blocchi senza estrarre. Prevedere spazio per le copie conservate, il volume estratto e PostgreSQL, con margine per indici, WAL e dump espansi. Servono hard link e permessi POSIX. La RAM di age per la derivazione della chiave è separata dall'heap Node. Un disco pieno, un timeout o un'interruzione richiedono di ripetere l'operazione.

**Traffico Free** — Al massimo nominale due letture del DB da 500 MB e una di Storage da 1 GB valgono circa 2 GB per esecuzione prima di overhead, metadati e differenze del dump. Quattro copie complete potrebbero richiedere circa 8 GB più il traffico degli utenti. Verificare nel dashboard le quote residue di egress condivise e il consumo di entrambi gli ambienti. La capacità tecnica di una copia non garantisce quattro esecuzioni gratuite a pieno carico. Non attivare piani a pagamento. Se la quota è insufficiente, registrare il rischio sul RPO e riesaminare la frequenza o progettare una cache locale cifrata incrementale prima di continuare. Verifica e seconda copia locale non consumano traffico remoto.

## Recupero isolato e criteri di accettazione

**Procedura di laboratorio, non collaudata integralmente.** Per le prove usare solo dati sintetici. Prima di procedere a un recupero di dati reali verificare la copertura delle cancellazioni fino al momento del recupero. Se manca una fonte attendibile, fermarsi prima di caricare i dati o le foto. Per una prova integrata separata predisporre un Mac isolato, volume cifrato temporaneo, firewall senza uscita verso progetti reali, nessuna variabile cloud ereditata, nessun link Supabase e nessun SMTP esterno. Il programma non contiene un comando restore. Non puntare mai psql o la CLI ai due progetti esistenti.

1. Registrare ora e motivo dell'incidente. Scegliere una copia verificata, confrontare il digest esterno, controllare revisione e versioni. Non accettare SQL di origine ignota. La decifratura su disco è esplicita, fuori dal checkout, su un volume isolato. Impostare percorsi assoluti reali.

```sh
tool="$PWD/admin/m10/backup.mjs"
cd /Volumes/TJ-DR
node "$tool" extract /Volumes/TJ-DR/COPIA.v2.age
```

L'estrazione richiede la conferma ESTRAGGO prima della passphrase e scrive in una nuova directory privata .partial- sul volume scelto. Attendere il percorso review- e il codice 0. Solo il completamento del manifest, la fine esatta del flusso e l'esito positivo di age autorizzano la pubblicazione. Non utilizzare residui .partial- dopo crash o spegnimenti. Per un controllo indipendente, dentro review- eseguire `shasum -a 256 schema.sql data.sql inventory.json links.ndjson files.ndjson` e confrontare con schema, data, inventory, links e files del manifest. Gli indici contengono dati riservati.

2. Prima di aprire il servizio applicare il blocco privacy descritto sotto. Creare un nuovo stack locale vuoto da una cartella usa e getta con `supabase init`, controllare porte libere e binding locali, poi `supabase start`. Precaricare le immagini prima dell'isolamento. Tenere privato l'output con le chiavi locali. Confrontare versioni GoTrue, Storage e PostgreSQL, colonne generate e nomi COPY, ruoli, estensioni e permessi. Stessa major e migrazioni gestite compatibili sono prerequisiti. Non copiare le password dei ruoli o ridefinire i ruoli di sistema. Ricreare eventuali ruoli personalizzati dopo revisione con privilegi minimi e nuove credenziali.
3. Per il laboratorio riapplicare in ordine le migrazioni Git della revisione registrata su stack vuoto. Confrontare con schema.sql, policy e trigger inventariati. Non eseguire sia schema.sql sia le migrazioni sullo stesso schema. Le migrazioni ricreano anche bucket, policy Storage e trigger di protezione che il dump dei soli schemi applicativi esclude. Qualunque divergenza non spiegata blocca il recupero.
4. Per il solo laboratorio sintetico, identificare il container database appena creato tramite `docker ps`. Confrontare ID, nome e progetto con la cartella locale e verificare che auth.users e le tabelle applicative siano vuote. Esempio Bash con il checkout già alla revisione corretta, da eseguire dopo aver sostituito i segnaposto. Non passare connessioni remote. Tenere Auth e client inattivi durante il caricamento.

```bash
set -euo pipefail
db='ID_CONTAINER_LOCALE_APPENA_CREATO'
repo='/percorso/checkout'
review='/Volumes/TJ-DR/review-XXXXXX'
local_sql() {
  docker exec -i "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}
test "$(local_sql -Atc 'select count(*) from auth.users')" = 0
for migration in "$repo"/supabase/migrations/*.sql; do
  local_sql < "$migration"
done
local_sql --single-transaction -c 'SET LOCAL session_replication_role = replica' -f - < "$review/data.sql"
```

Il ruolo replica evita effetti dei trigger durante COPY e sospende anche controlli FK. Usarlo solo localmente nella singola transazione indicata. In caso di errore scartare il laboratorio e ripartire vuoti. Verificare esplicitamente anti-join su identities→users, profiles→users, cataloghi e diario→profiles, receipt→profiles e media→entità con la coppia user_id e ID. Riconciliare ogni conteggio col manifest prima delle esclusioni, poi documentare tutte le differenze autorizzate. Confrontare gli UUID e l'assenza di sessioni trasferite.
5. Ricreare solo le foto ammesse. Per ogni indice verificare SHA-256 di N.bin, file, MIME e proprietario nelle righe corrispondenti di files.ndjson e links.ndjson. Con il client Storage locale autenticato come proprietario sintetico usare `storage.from("journal-photos").upload(path, bytes, {contentType: mime, upsert: false})` con il percorso esatto. Non scrivere direttamente storage.objects e non duplicare public.media. Registrare eventuali nuovi ID Storage. Scaricare con download(path), ricalcolare SHA-256 e confrontare con il campo sha256 della riga con index N di files.ndjson. Nessun errore, orfano o duplicato è accettabile. Non ripristinare file di account bloccati.
6. Configurare il frontend solo con URL loopback e chiave pubblica locale. In due profili browser sintetici distinti controllare login, cataloghi, giacenze, diario e foto. Come B tentare lettura e modifica di una riga di A e download diretto della sua foto. Attendersi zero righe o diniego, originale invariato. Ripetere come anonimo. Confrontare pg_policies e relrowsecurity con le migrazioni. Verificare hook con dichiarazione valida e mancante. Se la password non funziona, fermarsi, verificare versione e provider, poi provare recupero con Mailpit locale. Non creare un secondo UUID. Provare la cancellazione su un utente sintetico verificando l'altro.
7. Registrare durata, esito ed eccezioni senza dati personali. Smontare e dismettere il laboratorio cifrato dopo la verifica. Nessuna promozione automatica o modifica di staging e produzione.

### Blocco privacy obbligatorio

Il marker privato protegge le scritture e conserva il lotto ancora da confermare. La cancellazione definitiva rimuove anche il marker in cascata. Un vecchio dump non può conoscere le richieste successive. La [proposta separata per il registro delle cancellazioni](m10-deletion-ledger-proposal.md) è rinviata per decisione del titolare. La Private Beta non dispone di un registro automatico. Non annotare UUID o indirizzi in chiaro come scorciatoia.

**Se non si possono verificare le cancellazioni successive alla copia, il ripristino è vietato.** Conservare l'archivio cifrato in quarantena. La validità dei checksum e l'assenza di marker nel dump non dimostrano che non vi siano state cancellazioni. Se il progetto è perso e le evidenze indipendenti sono incomplete, il blocco rimane in vigore.

Quando è possibile ricostruire l'intero intervallo, confrontare in quarantena gli UUID con le evidenze autorevoli disponibili, includendo le richieste pendenti. Ripetere il controllo immediatamente prima di qualsiasi riattivazione. Escludere dai dati riattivabili tutti gli account cancellati, pendenti o dubbi e i relativi file. Riprodurre le cancellazioni nel solo laboratorio con la procedura applicativa revisionata. Per awaiting_storage riconciliare il lotto con le conferme originali prima di proseguire. Non azzerare il marker e non simulare conferme. Verificare assenza in Auth, profili, cataloghi, diario, ricevute, media e Storage. Rieseguire i controlli RLS e aggiornare tutte le copie secondo la politica approvata. Se la cronologia è incompleta o non è possibile verificare un lotto, **vietare la riapertura** finché non esiste prova sufficiente. Il test copre una cancellazione pendente, non un registro esterno.

## Configurazione da ricostruire separatamente

- Auth email/password, conferma email, policy password, durata sessioni, limiti, eventuale CAPTCHA, provider, Site URL e redirect esatti /auth/callback e /auth/recovery sulla sola origine prevista. Abilitare Before User Created su public.tj_before_user_created. Ricontrollare i grant a supabase_auth_admin. Vedere [Auth](supabase-auth.md).
- SMTP, dominio mittente, record DNS, credenziali e template. In laboratorio solo intercettazione locale. Rigenerare chiavi API, password DB, segreti JWT e chiavi di firma. Richiedere nuovo accesso e se necessario reset controllato.
- Bucket privato journal-photos, limite 3145728 byte e JPEG, PNG, WebP. Controllare restrizioni per prefisso, policy tj_photos_*, tj_photo_deletion_fence e trigger tj_guard_photo_write. Ripristinare anche configurazione delle API esposte, restrizioni di rete e SSL.
- Codice Edge Function delete-account da Git, versione runtime, verifica JWT secondo [procedura di eliminazione](account-deletion.md), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e TJ_ACCOUNT_DELETION_ORIGINS. Ricontrollare autenticazione recente, CORS e RPC begin, paths, acknowledge e finish. Non distribuire da questa procedura.
- Impostazioni Netlify, domini, contesti, VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY. Solo valori pubblici nel client. Nessuna configurazione di hosting nel dump.
- Nessun backup della chiave radice Supabase. Vault e colonne cifrate tramite pgsodium richiedono la chiave originale con procedura ufficiale separata prima della perdita del progetto. Non sovrascrivere chiavi di progetti esistenti. Nessuna garanzia di recupero per dati cifrati esternamente o locali nel browser.

## Evidenza M10

### Collaudi sul Mac confermati dal titolare

| Prova | Esito |
|---|---|
| Suite automatica M10 | 5/5 superati |
| Suite di capacità con archivio da 1,50 GiB | 4/4 superati |
| Cifratura, decifratura ed estrazione interattive | Superate |
| Ripristino sintetico PostgreSQL 17.12 | Riuscito |
| Ripristino GoTrue | Login con password originale, UUID e dichiarazione 18+ conservati |
| Annullamento del comando di produzione | Riuscito |
| Connessione diretta allo staging | IPv6 e TLS verificati |
| Backup reale di staging senza foto | 68 KiB, verifica offline riuscita e checksum coincidente |
| Backup reale di staging con una foto | 263 KiB, verifica offline riuscita e checksum coincidente |

I conteggi delle suite si riferiscono a esecuzioni distinte con prove in comune. I due archivi attestano la lettura dello staging e l'integrità delle copie verificate. Non è stato eseguito un ripristino integrato di database, Auth, Storage ed Edge Functions con le relative configurazioni. In particolare resta da provare il caricamento delle foto recuperate nello stack completo con accessi e policy ripristinati.

### Verifiche sintetiche su Linux

Strumenti utilizzati nelle prove M10: Node 24, PostgreSQL 17.12, age 1.2.1 e GoTrue 2.199.0. Verificati anche i prompt interattivi e la disponibilità dei comandi della CLI Supabase 3.6.0. Nessun dato di produzione utilizzato.

### Prova di capacità v2

Su Linux la suite M10_FULL ha superato cinque test con Node 24, heap old space limitato a 80 MiB. Generazione, verifica ed estrazione di 512 MiB di payload SQL sintetico e 342 oggetti binari sintetici da 3 MiB ciascuno (1.026 MiB) hanno prodotto 1.613.310.768 byte cifrati. Picco RSS del processo Node del test di volume di circa 88 MiB, esclusi i processi figli. La prova usa una chiave age locale usa e getta. La passphrase è stata verificata separatamente nella prova interattiva. Il test di capacità simula i flussi e non carica un database ospitato. La prova PostgreSQL separata usa dump e migrazioni reali con dati sintetici.

Respinti file age troncati o alterati, manifest mancante, checksum SQL e foto errati, dati extra e interruzione del produttore. Verificati anche bucket vuoto e rimozione delle estrazioni parziali sugli errori gestiti.
