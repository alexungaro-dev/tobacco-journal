import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { activate } from "../auth/invitation";
import { passwordError } from "../auth/inviteValidation";

export function Invitation({ hash }: { hash: string | null }) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState(hash ? "ready" : "invalid");
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    document.title = "Tobacodex — " + t("invite.title");
    document.documentElement.lang = i18n.language;
  }, [i18n.language, t]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hash || started.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get("password") ?? "");
    const problem = passwordError(password, String(fields.get("confirmation") ?? ""));
    if (problem) return setError(problem);
    if (!form.reportValidity()) return;
    started.current = true;
    form.reset();
    setError("");
    setState("busy");
    try {
      setState(await activate(hash, password));
    } catch {
      setState("failed");
    }
  }

  return (
    <main className="shell auth-shell">
      <section className="account auth-screen" aria-labelledby="invite-title">
        <select className="language" aria-label={t("language")} value={i18n.language}
          onChange={(e) => void i18n.changeLanguage(e.target.value)}>
          <option value="it">IT</option>
          <option value="en">EN</option>
        </select>
        <h1 id="invite-title">{t("invite.title")}</h1>
        <p role="status">{t("invite." + state)}</p>
        {state === "ready" && (
          <form onSubmit={submit} method="post">
            <fieldset>
              <p className="accountnote" id="invite-help">{t("auth.passwordHelp")}</p>
              {(["password", "confirmation"] as const).map((name) => (
                <div className="field" key={name}>
                  <label htmlFor={name}>{t(name === "password" ? "auth.newPassword" : "auth.confirmPassword")}</label>
                  <input id={name} name={name} required type="password" autoComplete="new-password"
                    aria-describedby="invite-help" />
                </div>
              ))}
              <label className="age-declaration">
                <input type="checkbox" required />
                <span>{t("profile.ageStatement")}</span>
              </label>
              {error && <p className="formerror" role="alert">{t(error)}</p>}
              <button className="btn" type="submit">{t("invite.submit")}</button>
            </fieldset>
          </form>
        )}
        <p className="legal-links">
          {state !== "busy" && <a href="/">{t("auth.login")}</a>}
          <a href="/#privacy" target="_blank" rel="noopener">{t("legal.privacy")}</a>
          <a href="/#disclaimer" target="_blank" rel="noopener">{t("legal.disclaimer")}</a>
        </p>
      </section>
    </main>
  );
}
