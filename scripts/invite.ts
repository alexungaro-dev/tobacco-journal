import { AuthAdminApi } from "@supabase/supabase-js";
import { AGE_STATEMENT_VERSION } from "../src/auth/profile";
import it from "../src/locales/it.json";

type Inputs = {
  ask: (prompt: string) => Promise<string>;
  secret: () => string;
  transport: typeof fetch;
};

export async function invite({ ask, secret, transport }: Inputs) {
  const ref = "vctbkzcfywcumdiugkpj";
  const origin = "https://" + ref + ".supabase.co";
  const email = (await ask("Tobacodex STAGING — " + origin + "\nEmail dell’invitato: ")).trim();
  if (email.length > 254 || !/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(email)) {
    return "Indirizzo email non valido o non supportato.";
  }

  const version = AGE_STATEMENT_VERSION;
  const declaration = await ask(
    `«${it.profile.ageStatement}»\nVersione ${version}. Solo se l’interessato ha realmente fornito questa dichiarazione, scrivi CONFERMO 18+: `,
  );
  if (declaration !== "CONFERMO 18+") return "Annullato.";
  const confirmation = await ask(
    `STAGING ${origin}\nInvito reale a ${email}. Per procedere scrivi INVIA ${ref}: `,
  );
  if (confirmation !== "INVIA " + ref) return "Annullato.";

  const key = secret();
  if (!/^sb_secret_[a-zA-Z0-9_-]+$/.test(key)) return "Serve una Secret key di staging.";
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
  const uncertain = "Esito incerto. Controlla Authentication → Users nello staging prima di riprovare.";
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
