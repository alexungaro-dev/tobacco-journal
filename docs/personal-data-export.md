# Esportazione dei dati personali · M09.1

Da **Account → Esporta i miei dati** il browser prepara un file
`tobacodex-personal-data-YYYY-MM-DD.json` in UTF-8. Il documento contiene dati
personali, foto e metadati incorporati nelle immagini originali. Conservalo in
un luogo privato.

## Formato v1

| Chiave | Contenuto |
| --- | --- |
| `format`, `version` | `tobacodex-personal-data`, `1`. |
| `startedAt`, `exportedAt` | Inizio e fine della raccolta, in UTC ISO 8601. |
| `account` | Identificativo ed email Auth, date di creazione e conferma email disponibili, eventuali nomi iniziali e campi riconosciuti della dichiarazione d’età. |
| `profile` | Riga del profilo con i campi persistenti, comprese le preferenze. |
| `pipes`, `tobaccos`, `cigars`, `smoking_sessions` | Righe applicative complete, con riferimenti, timestamp, payload storici, snapshot e copie inline conservate nei campi JSON. |
| `smoking_session_receipts` | Ricevute di registrazione del Diario, incluse quelle residue dopo la rimozione di una singola fumata. |
| `media` | Metadati delle fotografie associati alle schede. |
| `photos` | File del prefisso dell’utente in `journal-photos` con percorso, ID della relativa riga `media` se presente, metadati del listing Storage, SHA-256 e byte originali in `dataUrl`. I file senza riga `media` hanno `mediaId: null`. |

Per recuperare una foto, decodifica in Base64 la parte di `dataUrl` dopo la
virgola, salvala con l’estensione corrispondente al MIME nel prefisso e
confronta il file con `sha256`. Le immagini inline storiche sono conservate
nel payload originale. I JSON di Pipe, Tabacchi, Sigari e Diario continuano a
usare i loro formati. L’export M09.1 non è un formato di importazione o
ripristino dell’identità Auth.

## Perimetro e limiti

- Le letture usano la sessione dell’utente, il filtro proprietario e le policy
  RLS esistenti. L’API Storage usa POST per il listing, che è un’operazione
  di sola lettura. Credenziali, token, log del fornitore, backup amministrativi
  e l’archivio Pipe presente soltanto nel browser restano fuori dall’export.
- La raccolta usa più richieste e non è uno snapshot transazionale. Evita
  modifiche concorrenti durante l’export. Un errore di rete, una foto mancante
  o non verificabile oppure la perdita della sessione interrompono il
  download. L’export verifica i byte Storage rispetto a dimensione, formato e
  decodifica dell’immagine, e confronta l’hash quando il riferimento attivo
  contiene un hash. Le copie inline preesistenti restano archiviate come
  ricevute dal database.
- Il limite del singolo JSON è **64 MiB**. Base64 aumenta la dimensione delle
  fotografie e il browser prepara il documento in memoria. Se il limite
  viene superato non viene offerto un file parziale. Per collezioni più
  grandi, un’evoluzione possibile è uno ZIP scritto a flusso con manifest
  JSON e foto binarie.

## Verifiche

- Typecheck, build Vite e suite unitaria. Il test di esportazione rifiuta
  sessioni assenti, scadute e appartenenti a un altro utente prima di leggere
  i dati dell’account.
- Chromium con Supabase simulato. I test scaricano e decodificano il JSON
  con due pipe, cataloghi, Diario, metadati e due foto. Le pagine simulate
  sono più corte del limite richiesto e includono un file senza riga
  `media`. I test controllano le richieste in sola lettura e l’isolamento,
  e verificano l’assenza di download su rete interrotta, foto mancante o
  troncata, riga di altro utente, sessione respinta o revocata e chiusura
  del dialogo.
- Suite SQL delle policy e dei vincoli su PostgreSQL locale. Il runner usa
  uno schema Storage minimale. Il comportamento dell’API Storage di un
  progetto Supabase reale resta da verificare su un ambiente di prova.
