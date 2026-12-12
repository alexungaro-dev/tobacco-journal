# M11 · Checklist privacy prima degli inviti

**Decisioni operative confermate. Questioni giuridiche e contrattuali aperte.** [Analisi giuridica, fonti e basi per finalità](m11-privacy-review.md). La checklist distingue evidenze tecniche, decisioni del titolare e verifiche residue. Nessuna attestazione di conformità.

## Cosa risulta dal repository

| Trattamento | Evidenza e perimetro |
| --- | --- |
| Account, conferma e recupero | Supabase Auth gestisce email, identificativo, credenziale derivata dalla password e sessioni. Conferma e recupero usano PKCE. L’invito M09.3c usa TokenHash e una sessione temporanea in memoria. L’eventuale SMTP personalizzato, il fornitore e la configurazione di invio non risultano dal codice. |
| Profilo e autodichiarazione | Il profilo conserva lingua e preferenze. I nomi sono facoltativi e i valori iniziali possono restare in Auth. La dichiarazione 18+ con versione è modificabile tra i metadati Auth e non costituisce una verifica dell’età. La presenza della funzione SQL non attesta che l’hook sia attivo sul progetto. |
| Cataloghi, Diario e fotografie | Dati utente e riferimenti sono in PostgreSQL. Il bucket privato contiene i file originali. I byte possono includere metadati incorporati. Note, provenienza e foto possono contenere dati di terzi. Le ricevute tecniche possono sopravvivere alla singola fumata. |
| Browser | Sessione persistente, verificatori temporanei per i flussi Auth, lingua, marcatore di recupero per scheda ed eventuale archivio storico Pipe. Quest’ultimo e i JSON già scaricati restano sul dispositivo dopo logout o cancellazione del cloud. |
| Esportazione M09.1 | L’export Account include record attivi, metadati e byte fotografici recuperabili nel perimetro dell’account. È un JSON fino a 64 MiB raccolto con richieste distinte. Credenziali, log, copie amministrative e archivio solo locale restano fuori. I JSON di raccolta hanno percorsi di importazione propri. |
| Cancellazione M09.2 e M09.3a | Una password appena verificata da Supabase Auth e una conferma esplicita autorizzano il flusso. Il codice cancella attraverso l’API Storage, verifica le conferme e rimuove dati attivi e identità Auth. Backup, log, email e copie locali hanno cicli distinti. |
| Hosting e altre integrazioni | Netlify ospita il frontend. Supabase fornisce Auth, database, Storage e la Edge Function. Il codice esaminato non integra altri servizi di analisi o pubblicità. Verificare anche integrazioni e script attivati nei pannelli o aggiunti nelle risposte del sito. |

Riferimenti tecnici. [Auth e callback](../src/auth/session.ts),
[profilo](profile-privacy.md), [Schema e Storage](../supabase/README.md),
[export M09.1](personal-data-export.md),
[cancellazione e collaudo](account-deletion.md), [hosting](../netlify.toml).

## Verifiche completate e relativo perimetro

- [x] Riesaminati export M09.1, cancellazione e [limiti del ripristino M10](m10-backup-recovery.md). Il JSON usa letture distinte, non costituisce un’istantanea atomica e non sostituisce la risposta a una richiesta di accesso.
- [x] Riesaminata la [PR #17](https://github.com/alexungaro-dev/tobacco-journal/pull/17) alla revisione 976f6a7 (solo README rispetto a cef4e77). Il gestore riferisce collaudo staging su a06febb, inclusi Gmail, attivazione, recupero e riapertura. Registrato un errore temporaneo di profilo di causa ignota. La scadenza naturale resta da provare.
- [x] Consultati i sorgenti ufficiali dei termini, del DPA e della lista subfornitori Supabase. Non verificati il contratto specifico né le altre fonti web bloccate.
- [x] Test locali delle pagine pubbliche IT/EN, accesso da Account, link email, guida e visualizzazione mobile. Nessuna verifica dei pannelli o dell’ambiente produttivo nell’ambito M11.

## Decisioni approvate e configurazioni riferite dal gestore

- [x] Alessandro Ungaro, Irlanda, recapito privacy e assistenza `alexungaro.dev@gmail.com`. Progetto personale, ricreativo e gratuito, senza scopi commerciali, pubblicità o profilazione commerciale. Massimo quattro persone maggiorenni conosciute personalmente, accesso solo su invito. Autodichiarazione 18+ senza verifica documentale.
- [x] Supabase Free, database West EU Ireland. Scrittura Auth Audit Logs nel database disattivata. Netlify Free con Web Analytics, Real User Monitoring, Log Drains e Identity disattivati. Non si presume assenza di altri log o trattamento esclusivamente UE.
- [x] Gmail consumer per assistenza e previsto per SMTP produttivo. Spam accettato come rischio di recapito per la beta. Idoneità giuridica e contrattuale ancora aperta.
- [x] M10 accetta per questa beta il rischio di ripristino integrato non collaudato. RPO nominale sette giorni con copie riuscite, perdita potenzialmente maggiore, nessun recupero puntuale, RTO non misurato. Dipendenze da Mac, supporto separato, chiavi e quote Free. Nessun registro automatico delle cancellazioni. **Se non si possono verificare le cancellazioni intervenute dopo la copia, vietare il ripristino e tenere l’archivio cifrato in quarantena.** Il checksum o l’assenza di marker non bastano.

## Conservazione e gestione manuale confermate dal titolare

- [x] Account attivi, dichiarazioni e contenuti fino alla cancellazione. Revisione manuale dopo 12 mesi di inattività.
- [x] Rimozione manuale degli inviti inutilizzati entro 30 giorni dall’invio. La scadenza del token è distinta dalla rimozione dell’invito.
- [x] Email di assistenza per 90 giorni dalla risoluzione salvo necessità giustificate.
- [x] Ultime quattro copie settimanali verificate, cifrate con age e conservate localmente e su supporto separato. Passphrase separata. Copie straordinarie per un massimo di 30 giorni salvo necessità documentate. Rotazione manuale su entrambi i supporti secondo M10.
- [x] Log secondo le politiche effettive dei fornitori. Nessun automatismo di cancellazione introdotto.
- [x] Alessandro Ungaro gestisce manualmente le richieste privacy ricevute a `alexungaro.dev@gmail.com`. Le spunte attestano la decisione, non l’esecuzione di ogni controllo.

## Questioni giuridiche e contrattuali ancora aperte

1. [ ] **Contratto Supabase.** Verificare condizioni applicabili e risolvere l’incompatibilità potenziale del §3(e) con l’uso personale. Vale anche se si applicasse l’esenzione domestica.
2. [ ] **Perimetro e liceità.** Documentare valutazione art. 2(2)(c), paesi, basi per finalità, bilanciamenti, rischio art. 9 e screening DPIA. Se mancano una base necessaria o una condizione art. 9 applicabile, non procedere.
3. [ ] **Fornitori.** Verificare ruolo e contratto di ogni servizio, DPA Supabase e Netlify Free, assenza di DPA dimostrato per Gmail consumer, subfornitori, trasferimenti e garanzie. Bloccare ogni flusso privo di accordo o garanzia obbligatori. Controllare storage, cookie, script, header e log effettivi anche prima del login.
4. [ ] **Diritti e termini applicabili.** Registrare ricezione e scadenza, verificare l’identità in modo proporzionato solo con dubbi ragionevoli, proteggere dati di terzi e concordare consegna sicura anche oltre 64 MiB. Se il GDPR si applica, rispondere senza ritardo ingiustificato entro un mese, motivando entro quel mese l’eventuale proroga di altri due per complessità o numero. In caso di mancato accoglimento motivare e indicare reclamo e ricorso entro un mese. Verificare il canale della DPC irlandese e delle altre autorità competenti.

## Verifiche tecniche e dipendenze

- [ ] **Prove operative.** Verificare export con foto e cancellazione con due account sintetici, errori parziali, sessioni e file residui. Documentare la verifica indipendente delle cancellazioni oppure mantenere il blocco M10. Collaudare scadenza naturale in staging.
- [ ] **Pubblicazione coordinata.** La PR #17 aggiorna i testi di invito, attivazione, dichiarazione ed email. Verificare insieme #17 e #19 con la [checklist tecnica](private-beta-release.md). Conservare la versione pubblicata e la data. Il merge documentale non risolve le questioni aperte e non equivale all’autorizzazione al rilascio.
