# M09.3c · Verifica degli inviti / Invitation review

[Procedura staging](invite-staging.md) · [Template HTML](../supabase/templates/invite.html) · [English](#english)

## Italiano

### Collaudo finale riferito dal gestore su a06febb

Nello staging il gestore ha verificato il nuovo template su Gmail, SPF, DKIM
e DMARC tutti PASS, riapertura nella stessa scheda, attivazione con e senza
nome e cognome, recupero password e collegamento permanente al login.

Durante un accesso si è verificato un errore temporaneo di inizializzazione
del profilo mentre un altro account risultava connesso. Dopo logout e nuovo
accesso non si è ripresentato. La causa non è stata accertata. La concomitanza
non dimostra un nesso causale. Se ricapita, annotare ambiente, ora e sequenza
dei passaggi senza dati personali o credenziali.

Restano aperti il collaudo della scadenza naturale e il rischio di recapito
nello spam, accettato per la Private Beta. Il collaudo precede l’estensione
dello strumento da Terminale alla produzione.

### Collaudo riferito dal gestore su dc126ab

Superati nello staging invio amministrativo, consegna, blocco delle registrazioni,
hook 18+, validazioni, attivazione, primo login, rifiuto del token riutilizzato
e di uno fittizio, protezione di una sessione esistente senza consumare un
invito valido, recupero password e isolamento dei cataloghi. Resta da provare
la scadenza naturale con un invito dedicato lasciato inutilizzato oltre il
tempo configurato. Non cambiare la durata per il test.

Un primo link apparentemente corretto ha mostrato subito un errore. Un nuovo
invito allo stesso indirizzo dopo la cancellazione dell’account di prova ha
funzionato incollando il link, così come le aperture successive dall’email.
Sono cambiati sia il token sia il contesto. Non si può attribuire la causa a
Netlify o Gmail. Non cancellare altri utenti per riprodurre l’episodio.

### Come distinguere gli errori

- Prima dell’invio la pagina verifica soltanto percorso e formato. Un errore
  immediato indica frammento mancante, alterato o URL incompatibile. Per
  sicurezza rifiutiamo query aggiuntive, token multipli e tipi diversi.
  La riscrittura SPA 200 di netlify.toml serve index.html. Il frammento
  dopo # non viene inviato via HTTP. Un redirect HTTP senza frammento di
  norma lo eredita, ma una destinazione con un proprio frammento, una pagina
  intermedia che ricostruisce l’URL, un browser incorporato o un sistema di
  tracciamento possono perderlo. Visitor Access non è stato ispezionato.
- Dopo la lettura il frammento è rimosso. Ricaricando si perde il codice.
  Riaprire l’originale nella stessa scheda ora reinizializza il modulo anche
  quando cambia solo il frammento. Si accetta anche /auth/invite/ con slash.
  Non si conserva il codice nello storage. Prima superare Visitor Access,
  poi aprire il link nel medesimo browser senza sessione Supabase attiva.
  Per isolare un redirect usare il link sintetico della guida, senza inviarlo.
  Registrare solo percorso, fase e presenza del frammento prima del caricamento,
  mai il valore, schermate con URL completi, sorgenti email o file HAR.
- All’invio, una sessione attiva blocca la verifica. Un rifiuto del codice da
  Auth può indicare scadenza, invalidità o riuso, spesso indistinguibili.
  Con errori di rete o salvataggio l’esito può essere incerto. Se il codice
  è già stato consumato, provare il recupero password.
- Nome e cognome facoltativi seguono la normalizzazione del profilo (80
  caratteri Unicode per campo, nessun controllo). Prima della verifica si
  validano entrambi. Solo i valori non vuoti mancanti nei metadati ricevuti
  vengono inviati insieme alla password. Al primo login ensureProfile crea
  la riga ignorando i conflitti. Le righe esistenti restano interamente
  invariate. Modificare i dati successivamente in Account. La copia iniziale
  può rimanere in Auth. Nessuna migrazione.

### Gmail e recapito

Due destinatari Gmail distinti hanno trovato il messaggio nello spam. Dopo
“Non spam” un invio successivo a uno dei due è arrivato in posta in arrivo.
È compatibile con un filtro personalizzato. Non prova un miglioramento
generale della reputazione. Il successivo collaudo su a06febb ha dato PASS
per SPF, DKIM e DMARC. La causa del filtro resta sconosciuta.

1. In Gmail sul web aprire **Altro → Mostra originale** per un messaggio
   nello spam e uno consegnato. Leggere localmente Authentication-Results
   aggiunto da Gmail. SPF verifica il dominio envelope (smtp.mailfrom),
   DKIM il dominio della firma (header.d). DMARC richiede almeno uno dei
   due con esito pass e dominio allineato al From visibile (header.from).
   Annotare solo pass/fail/none e allineamento. Non condividere l’originale.
2. Mantenere Gmail SMTP per i bassi volumi. Verificare che il From corrisponda
   alla casella Gmail autenticata, con nome stabile Tobacodex, 2FA, password
   per app custodita in Supabase e TLS. Per @gmail.com Google gestisce DNS
   e firme. Non aggiungere record SPF/DKIM/DMARC a netlify.app e non simulare
   un mittente di un altro dominio. Per alias controllare l’allineamento reale.
3. Inviare singolarmente solo a chi si aspetta l’invito. Evitare raffiche,
   reinvii inutili, URL abbreviati, redirect commerciali, tracking e allegati.
   Il template usa testo leggibile, un solo link temporaneo e il login sulla
   stessa origine. Anche con autenticazione valida possono influire reputazione
   del mittente e dei link, dominio condiviso, cronologia e contenuto.
   Il destinatario che riconosce l’invito può usare “Non spam”.
4. Non c’è garanzia di inbox. Gmail personale ha limiti e controlli antiabuso,
   poca telemetria di consegna e nessun controllo diretto sulla reputazione
   del dominio. Controllare anche il recupero password. Valutare un dominio
   controllato o un servizio transazionale solo se il problema persiste,
   dopo approvazione separata.

### Solo le modifiche nuove

- Nello staging privato aggiornato salvare il vecchio template e seguire il
  punto 4 della [guida](invite-staging.md). Verificare IT/EN, pulsante,
  link permanente e leggibilità su Gmail mobile/desktop e, se disponibili,
  Apple Mail e Outlook. Controllare cartella e autenticazione come sopra.
- Provare il link sintetico attraverso Visitor Access, ricaricare e riaprire
  nella stessa scheda. Verificare il messaggio locale e il modulo vuoto.
- Con due nuovi inviti autorizzati provare campi vuoti e nomi Unicode con spazi.
  Prima dell’invio valido provare 81 caratteri. Verificare primo login, dati in
  Account, modifica e nuovo login senza ripristino dei nomi iniziali.
- Verificare il pulsante Accedi e salvare nei preferiti o sulla Home solo la
  pagina aperta da quel pulsante. Provare rete assente con dati sintetici.

## English

On a06febb the operator confirmed Gmail rendering, SPF/DKIM/DMARC PASS,
same-tab reopening, activation with and without names, password recovery and
the permanent login link in staging. A transient profile initialization error
occurred while another account was connected. It did not recur after signing
out and in again. The cause is unknown. Spam placement remains an accepted
Private Beta limitation. This test predates the production CLI extension.

The operator verified administrative invitations and delivery on staging at
dc126ab, disabled public signup, the age hook, form checks, activation, first
login, rejection of fake and reused tokens, existing-session protection without
consuming a valid token, recovery and catalogue isolation. Natural expiry still
needs a dedicated untouched invitation beyond the configured lifetime.

In staging only, back up **Invite user** in Supabase Authentication → Email
Templates. Paste the raw [HTML](../supabase/templates/invite.html), save and
check both links. Use the staging Site URL without a trailing slash. Keep the
fragment intact, disable link tracking and leave recovery templates unchanged.
Use a fresh invitation. Old messages do not change.

An immediate error on the first attempt was not reproduced consistently.
The fragment is client-only. Visitor Access, in-app browser transitions or
link rewriting may lose it. A refresh after the URL is cleaned always loses
it. Pass the visitor gate first, then reopen the original in the same browser.
A fragment-only navigation resets the form. A signed-in session blocks
verification. Rejection after submission may mean expiry, reuse or an invalid
code. Network or password errors may require password recovery.

Check only the changes with fresh test addresses. Test the bilingual email
on desktop and mobile, both links, a refresh and reopening in the same tab.
Try blank names, 81 characters and trimmed Unicode names. Only missing Auth
name fields are supplied. First login creates a profile without overwriting
existing rows. Edit names in Account and sign in again. Initial metadata can
remain in Auth. Bookmark the sign-in page, never the invitation.

Two Gmail recipients reported spam. One later received an inbox delivery
after marking the earlier message as not spam. This does not identify a
cause. In Gmail **Show original**, check SPF for the envelope domain, DKIM
for the signing domain and DMARC alignment with the visible From. At least
one aligned SPF or DKIM pass is needed. Never share raw messages or links.
Use the authenticated Gmail sender, TLS and an app password. Google manages
gmail.com DNS. Keep sends expected and infrequent, avoid tracking, and check
recovery delivery too. Reputation, filtering and quotas remain outside the
app’s control. No paid change is proposed.

### Riferimenti / References

- [Google · Email sender guidelines](https://support.google.com/a/answer/81126)
- [Gmail · Check authentication](https://support.google.com/mail/answer/180707)
- [HTTP redirects and fragments · RFC 9110 §10.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-10.2.2)
- [Supabase · Email templates](https://supabase.com/docs/guides/auth/auth-email-templates)
