# Milestone 08 — Profilo, registrazione e privacy

> M09.3c — Per i nuovi utenti il gestore raccoglie la dichiarazione prima dell’invito. I metadati passano dallo strumento locale all’hook. La riconferma nel browser non riscrive i metadati. Vedi [collaudo inviti](invite-staging.md).

## Profilo e compatibilità

La migrazione `20261203120000_profile_names.sql` aggiunge `given_name` e
`family_name` nullable, fino a 80 caratteri Unicode per campo. Il client
normalizza i campi vuoti a NULL. UUID, `display_name`, RLS, preferenze, cataloghi
e Diario mantengono lo schema esistente. Per un nuovo account i nomi arrivano
come metadati del signup e inizializzano il profilo al primo accesso. L'upsert
ignora i conflitti e preserva i profili esistenti. L'interfaccia legge e salva
i nomi in `profiles` e usa queste colonne per l'avatar. Un salvataggio aggiorna
solo il profilo dell'utente corrente e richiede che entrambi i nomi coincidano
con quelli letti all'apertura. In caso di conflitto, il modulo conserva la bozza
e offre il ricaricamento esplicito. Un errore di lettura dei nomi lascia
disponibile l'area autenticata se il profilo di base è pronto.

## Hook Auth e dichiarazione

`20261203120100_signup_age_hook.sql` installa la funzione invoker
`public.tj_before_user_created(jsonb)`. Il ruolo `supabase_auth_admin` può
eseguirla. I ruoli pubblici e dell'app non possono. Non occorre una chiave
amministrativa nel frontend.

Il contratto [Before User Created](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook)
espone `user.app_metadata.provider`, `user.is_anonymous` e
`user.user_metadata`. Per email non anonime la funzione accetta esattamente
`{"affirmed":true,"version":"2026-12-03-v1"}` in
`user.user_metadata.age_declaration`. In caso contrario restituisce
`error.http_code = 400`. Il hook non scrive nelle tabelle e non viene chiamato
dal frontend. Il runner isolato esercita il contratto con GoTrue 2.199.0 e
PostgreSQL 17, inclusa la mancata creazione degli utenti respinti.

La dichiarazione è un'autodichiarazione. Supabase conserva i metadati ricevuti
dal signup in `auth.users.raw_user_meta_data`, inclusi i valori iniziali dei nomi
e la dichiarazione. L'utente può modificare i propri metadati e questi valori
non sono una prova immutabile. Il controllo si applica al momento della
creazione. Gli account esistenti non ricevono dichiarazioni retroattive.
Il rilascio deve verificare conservazione e rimozione dei metadati di signup,
compresa la copia dei nomi iniziali. Le modifiche in Account aggiornano
`profiles` e non sincronizzano quella copia.

Un eventuale registro formale richiede decisioni su finalità, base giuridica,
durata e cancellazione. Se approvato, predisporre un record privato con UUID
dell'account, versione del testo e timestamp assegnato dal server, scritto
solo lato server nel percorso di creazione riuscita. Vietare accesso diretto
ai ruoli client. Non archiviare data di nascita, IP, documenti o foto per
questo scopo. Il hook pre-creazione può rifiutare l'evento ma l'UUID non ha
ancora una riga in `auth.users`; un registro transazionale richiederebbe
un passaggio successivo coordinato con la creazione dell'utente.

## Verifiche e rilascio manuale

Il Deploy Preview e la produzione condividono il progetto Supabase. Una
modifica a quel progetto incide su entrambi.

1. **A · Isolamento.** Eseguire `npm run typecheck`, `npm run build`,
   `npm test`, `npm run test:e2e -- --workers=2`,
   `bash supabase/tests/run-local.sh` (schema e RLS) e
   `bash supabase/tests/run-auth-local.sh` (HTTP Auth effettivo, porte non
   esposte, conferma automatica solo in questo test). In staging separato
   verificare conferma, reinvio, recupero, redirect PKCE ed email effettive.
   Verificare versione e comportamento Auth del progetto di destinazione
   e inventariare email/password, email OTP con creazione utente, inviti,
   creazione amministrativa, OAuth, SSO, telefono e accesso anonimo. Il
   contratto supportato dall'app è la registrazione email/password con
   dichiarazione. I flussi alternativi che invocano il hook senza lo stesso
   payload vengono respinti. Verificare singolarmente eventuali percorsi
   privilegiati, che possono seguire un flusso diverso, prima di abilitare.
2. **B · Schema e preview.** Dopo approvazione manuale, applicare le due
   migrazioni additive in ordine, lasciando il hook disabilitato. Verificare
   preview con account esistenti e sintetici autorizzati. Per il rollback
   dello schema e dell'app, ripristinare il frontend precedente e lasciare
   le colonne additive per preservare i nomi. Per ritirare l'installazione
   del hook, accertarsi prima che sia disabilitato e rimuovere soltanto la
   funzione con `DROP FUNCTION public.tj_before_user_created(jsonb)` in
   una migrazione successiva. Non revocare privilegi condivisi sullo schema.
3. **C · Produzione.** Dopo revisione tecnica e legale, pubblicare il nuovo
   frontend e verificare accesso, recupero e registrazione. **Dalla preview
   della fase B fino alla conclusione della fase D la dichiarazione è
   obbligatoria solo nel nuovo frontend**. Il frontend precedente e
   richieste API dirette possono ancora creare utenti senza dichiarazione.
   Se questa finestra è inaccettabile, concordare una sospensione temporanea
   delle nuove registrazioni durante il passaggio.
4. **D · Attivazione.** In Supabase, aprire **Authentication → Hooks**,
   configurare **Before User Created** come funzione Postgres
   `public.tj_before_user_created`, quindi abilitare e salvare. Testare subito
   signup con dichiarazione, rifiuto senza dichiarazione e accesso, uscita e
   recupero di utenti esistenti. Per il rollback disabilitare il hook dal
   pannello prima di ripristinare un frontend precedente. Da quel momento
   resta il solo controllo del form sui frontend aggiornati.

## Informative e verifica browser

Privacy policy e disclaimer sono nelle sezioni pubbliche `/#privacy` e
`/#disclaimer`. Prima del rilascio completare dati del titolare, contatti,
basi giuridiche, destinatari e fornitori email, regioni, eventuali trasferimenti
e garanzie, conservazione e cancellazione (incluse foto, sessioni, log,
metadati Auth e backup del servizio), procedure per i diritti e revisione
della soglia/mercati applicabili.

| Tecnologia | Finalità e necessità |
| --- | --- |
| Cookie | Nessun cookie osservato nei flussi Playwright locali con API simulate. Verificare header di risposta e cookie del dominio reale, inclusi hosting e servizi iniettati. |
| localStorage SDK `sb-*` | Sessione persistente, access token, refresh token e verifier PKCE per ritorno da email. Dati di sessione sensibili leggibili dal JavaScript dell'origine. |
| localStorage `tj-language` | Mantiene la lingua scelta al reload. |
| localStorage `tj-pipes-v1` | Archivio storico nello stesso browser/origine. Sorgente per import esplicito, conservata al logout, senza cancellazione automatica. Può includere foto e note. |
| sessionStorage `tj-auth-recovery-user` | Recupero del contesto di cambio password dopo ricarica nella stessa scheda, senza conferire autorizzazioni. |
| File JSON | Backup esportati dall'utente, salvati fuori dallo storage del sito. |
| Script esterni e analytics | Nessun analytics o script di terze parti rilevato nel codice applicativo. Verificare eventuali iniezioni sul sito effettivo. |

La milestone non aggiunge cookie, analytics, storage del browser o banner.
