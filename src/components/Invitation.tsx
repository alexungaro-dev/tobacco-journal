import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { activate } from "../auth/invitation";
import { invitationHash, passwordError } from "../auth/inviteValidation";
import { normalizeName, type ProfileNames } from "../auth/profile";

export function Invitation({ hash: initialHash }: { hash: string | null }) {
  const { t, i18n } = useTranslation();
  const [revision, setRevision] = useState(0);
  const [hash, setHash] = useState(initialHash);
  const [state, setState] = useState(hash ? "ready" : "malformed");
  const [error, setError] = useState("");
  const submitting = useRef(false);

  useEffect(() => {
    document.title = "Tobacodex — " + t("invite.title");
    document.documentElement.lang = i18n.language;
  }, [i18n.language, t]);

  // Reopening the link in this tab can be a fragment-only navigation.
  // Never apply a newly supplied token to a form already filled in.
  useEffect(() => {
    function reopen() {
      const next = invitationHash(new URL(location.href));
      history.replaceState(null, "", "/auth/invite");
      if (submitting.current) return;
      setRevision(value => value + 1);
      setError("");
      setHash(next);
      setState(next ? "ready" : "malformed");
    }
    window.addEventListener("hashchange", reopen);
    return () => window.removeEventListener("hashchange", reopen);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hash || submitting.current || state !== "ready") return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get("password") ?? "");
    const problem = passwordError(password, String(fields.get("confirmation") ?? ""));
    if (problem) return setError(problem);
    if (!form.reportValidity()) return;
    let names: ProfileNames;
    try {
      names = {
        given_name: normalizeName(String(fields.get("given_name") ?? "")),
        family_name: normalizeName(String(fields.get("family_name") ?? "")),
      };
    } catch {
      return setError("profile.invalidName");
    }
    submitting.current = true;
    form.reset();
    setError("");
    setState("busy");
    try {
      setState(await activate(hash, password, names));
    } catch {
      setState("failed");
    } finally {
      submitting.current = false;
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
          <form key={revision} onSubmit={submit} method="post">
            <fieldset>
              <div className="field">
                <label htmlFor="given_name">{t("profile.givenOptional")}</label>
                <input id="given_name" name="given_name" autoComplete="given-name" />
              </div>
              <div className="field">
                <label htmlFor="family_name">{t("profile.familyOptional")}</label>
                <input id="family_name" name="family_name" autoComplete="family-name" />
              </div>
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
        {state === "done" && (
          <div className="invite-login">
            <a className="btn" href="/">{t("auth.login")}</a>
            <p>{t("invite.bookmark")}</p>
          </div>
        )}
        <p className="legal-links">
          {state !== "busy" && state !== "done" && <a href="/">{t("auth.login")}</a>}
          <a href="/#privacy" target="_blank" rel="noopener">{t("legal.privacy")}</a>
          <a href="/#disclaimer" target="_blank" rel="noopener">{t("legal.disclaimer")}</a>
        </p>
      </section>
    </main>
  );
}
