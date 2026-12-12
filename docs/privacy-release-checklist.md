# Checklist privacy prima degli inviti · M09.3b

Questa checklist accompagna Informativa, Disclaimer e Guida in italiano e
inglese. Il testo pubblico descrive il funzionamento osservabile nel
repository. Chi gestisce Tobacodex deve chiudere i punti sotto e completare
l’informativa con le informazioni applicabili prima di invitare utenti esterni.
La revisione tecnica non determina la conformità al GDPR.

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

## Checklist per il gestore

### Titolare, finalità e valutazione legale

- [ ] Confermare l’identificazione di Alessandro Ungaro come persona fisica
  che determina finalità e modalità del trattamento. Verificare che
  `alexungaro.dev@gmail.com` sia presidiato anche per richieste privacy e
  indicare eventuali ulteriori recapiti richiesti. Il repository conferma il
  recapito pubblicato, non chi accede alla casella o come viene gestita.
- [ ] Valutare il perimetro del GDPR e dell’eventuale eccezione personale o
  domestica per il gruppo effettivo di utenti. Il carattere personale e
  gratuito del progetto non risolve da solo questa valutazione.
- [ ] Identificare e documentare la base giuridica applicabile per ciascuna
  finalità. Distinguere gestione account, registrazione 18+, conservazione dei
  contenuti, sicurezza, invio di email, assistenza, log e backup. Chiarire
  quali dati sono necessari, quali facoltativi e le conseguenze se mancano.
- [ ] Valutare l’inserimento di dati di terzi in note e immagini e l’eventuale
  trattamento di categorie particolari di dati, se pertinente alla modalità
  d’uso. Confermare i paesi del pilota e il testo del Disclaimer. Descrivere
  l’autodichiarazione come tale e verificare il flusso reale riservato agli
  invitati, anche per percorsi Auth diversi dal form pubblico.

### Destinatari, localizzazione e garanzie

- [ ] In Supabase verificare regioni effettive di Auth, database, Storage e
  funzioni, collocazione di backup e log, accesso di supporto, piano attivo e
  subfornitori pertinenti.
- [ ] In Netlify verificare contesto di deploy, CDN e log, eventuali analytics
  o script aggiunti, integrazioni, subfornitori e accessi amministrativi.
  Verificare anche cookie e header effettivamente serviti.
- [ ] Verificare il servizio SMTP utilizzato da Supabase Auth, destinatari
  dei dati, log di consegna e impostazioni delle email di invito, conferma e
  recupero. Verificare anche il servizio che ospita la casella di assistenza.
- [ ] Confermare ruoli dei fornitori, destinatari effettivi, accordi applicabili
  ed eventuali trasferimenti internazionali, accessi da altri paesi e relative
  garanzie. Riportare nell’informativa solo quanto confermato.

### Conservazione, richieste e collaudo

- [ ] Stabilire criteri o durate effettive per account attivi e inattivi,
  registrazioni non confermate, dichiarazioni, foto originali e orfane, log
  Auth, Storage, Edge, hosting e SMTP, email di supporto e backup. Distinguere
  backup amministrativi, copie dei file Storage e copie locali.
- [ ] Provare M09.1 e M09.2/M09.3a in staging separato con due account
  sintetici. Verificare una foto recuperata dal JSON, credenziali recenti,
  isolamento, errori parziali, revoca delle sessioni e rimozione fisica dei
  file. Definire come riconciliare lotti non confermati e riapplicare le
  eliminazioni dopo un ripristino.
- [ ] Definire chi riceve e gestisce richieste di accesso, rettifica,
  cancellazione, limitazione, opposizione e portabilità, ove applicabili.
  Collaudare la verifica proporzionata dell’identità, la consegna sicura delle
  copie, la gestione dei dati di terzi, i tempi di risposta applicabili e il
  percorso per export oltre 64 MiB o richieste che includano dati fuori
  dall’export self-service.
- [ ] Confermare autorità di controllo e modalità di reclamo applicabili.
  Aggiornare IT/EN con i risultati verificati, conservare la versione
  pubblicata e controllare da smartphone accesso senza login, link email,
  menu Account e Guida.

Riferimenti per la revisione legale. [GDPR, artt. 2, 5, 6, 9, 12–22, 28,
44–49 e 77](https://eur-lex.europa.eu/eli/reg/2016/679/oj) ·
[Data Protection Commission irlandese](https://www.dataprotection.ie/).
