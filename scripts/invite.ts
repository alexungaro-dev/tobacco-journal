import { AuthAdminApi } from "@supabase/supabase-js";
import { AGE_STATEMENT_VERSION } from "../src/auth/profile";
import it from "../src/locales/it.json";
import { fingerprint, parseArgs, projects, type bindings } from "./invite-keys";

type Inputs = {
  args?: string[];
  keys: ReturnType<typeof bindings>;
  ask: (prompt: string) => Promise<string>;
  secret: (label: string) => string;
  transport: typeof fetch;
};

function validKey(key: string) {
  return /^sb_secret_[a-zA-Z0-9_-]+$/.test(key);
}

export async function invite({ args = [], keys, ask, secret, transport }: Inputs) {
  const mode = parseArgs(args);
  if (!mode) return "Argomenti non validi. Operazione annullata.";
  const { environment, bind } = mode;
  const ref = projects[environment];
  const production = environment === "production";
  const label = production ? "PRODUZIONE" : "STAGING";
  const origin = "https://" + ref + ".supabase.co";
  const target = label + " — " + origin;
  const cancelled = "Annullato.";
  if (production) {
    const answer = await ask(`Tobacodex ${target}\nScrivi CONFERMO PRODUZIONE: `);
    if (answer !== "CONFERMO PRODUZIONE") return cancelled;
  }

  if (bind) {
    const answer = await ask(`${target}\nVerifica il progetto nel pannello. Per associare la chiave senza inviare scrivi ASSOCIA ${ref}: `);
    if (answer !== "ASSOCIA " + ref) return cancelled;
    const key = secret(target);
    if (!validKey(key)) return "Secret key non valida.";
    return keys.bind(environment, fingerprint(key))
      ? null : "Associazione rifiutata. Verifica le impronte già presenti.";
  }

  const email = (await ask("Tobacodex " + target + "\nEmail dell’invitato: ")).trim();
  if (email.length > 254 || !/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(email)) {
    return "Indirizzo email non valido o non supportato.";
  }
  const version = AGE_STATEMENT_VERSION;
  const declaration = await ask(
    `«${it.profile.ageStatement}»\nVersione ${version}. Solo se l’interessato ha realmente fornito questa dichiarazione, scrivi CONFERMO 18+: `,
  );
  if (declaration !== "CONFERMO 18+") return cancelled;
  const confirmation = await ask(
    `${target}\nInvito reale a ${email}. Per procedere scrivi INVIA ${ref}: `,
  );
  if (confirmation !== "INVIA " + ref) return cancelled;
  if (production) {
    const recipient = await ask("PRODUZIONE — riscrivi l’email completa del destinatario per autorizzare l’invio: ");
    if (recipient !== email) return cancelled;
  }
  const key = secret(target);
  if (!validKey(key) || !keys.matches(environment, fingerprint(key))) {
    return "Chiave non associata a questo progetto. Nessun invio.";
  }
  const admin = new AuthAdminApi({
    url: origin + "/auth/v1",
    headers: { apikey: key, Authorization: "Bearer " + key },
    fetch: async (url, options) => {
      if (String(url) !== origin + "/auth/v1/invite" || options?.method !== "POST") {
        throw new Error("Destinazione inattesa");
      }
      return transport(url, { ...options, redirect: "error", signal: AbortSignal.timeout(20000) });
    },
  });
  const uncertain = "Esito incerto. Controlla Authentication → Users nel progetto selezionato prima di riprovare.";
  try {
    const { data, error } = await admin.inviteUserByEmail(email, {
      data: { age_declaration: { affirmed: true, version } },
    });
    if (!error) return data.user?.id ? null : uncertain;
    switch (error.status) {
      case 400: return "Richiesta rifiutata. Verifica email, hook e versione della dichiarazione.";
      case 401:
      case 403: return "Accesso negato. Verifica progetto e Secret key.";
      case 422: return "Verifica indirizzo ed eventuale account già presente.";
      case 429: return "Limite di invio raggiunto. Controlla Users prima di riprovare.";
      default: return uncertain;
    }
  } catch {
    return uncertain;
  }
}
