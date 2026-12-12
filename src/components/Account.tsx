import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { configuration, supabase, callbackUrl } from "../auth/client";
import { authErrorKey } from "../auth/config";
import { useAuthContext } from "../auth/AuthContext";

type Mode = "login" | "forgot";
export function Account({
  signingOut,
  onLogout,
}: {
  signingOut: boolean;
  onLogout: () => void;
}) {
  const { t } = useTranslation();
  const auth = useAuthContext();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const reset = auth.recovery;
  const busy = submitting || signingOut;
  const hasForm =
    configuration.status === "configured" && !auth.loading && !auth.sessionError;

  useEffect(() => {
    if (reset && hasForm) passwordField.current?.focus();
    else heading.current?.focus();
  }, [reset, hasForm, mode]);
  function switchMode(next: Mode) {
    setMode(next);
    setPassword("");
    setConfirmation("");
    setError("");
    auth.setMessage("");
  }
  async function run(action: () => Promise<void>) {
    if (busy || !supabase) return;
    setSubmitting(true);
    setError("");
    auth.setMessage("");
    try {
      await action();
    } catch (e) {
      setError(authErrorKey(e));
    } finally {
      setSubmitting(false);
      setPassword("");
      setConfirmation("");
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const client = supabase;
    if (reset && password.length < 12) {
      setError("auth.errors.password");
      return;
    }
    if (reset && password !== confirmation) {
      setError("auth.errors.mismatch");
      return;
    }
    await run(async () => {
      if (reset) {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        auth.finishRecovery();
        auth.setMessage("auth.passwordSaved");
      } else if (mode === "login") {
        const { error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        auth.setMessage("auth.signedIn");
      } else {
        const { error } = await client.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo: callbackUrl(true) },
        );
        if (error) throw error;
        auth.setMessage("auth.resetSent");
      }
    });
  }
  return (
    <section className="account auth-screen" aria-labelledby="auth-title">
      <h1 id="auth-title" ref={heading} tabIndex={-1}>
        {t(reset ? "auth.resetTitle" : `auth.${mode}Title`)}
      </h1>
      {!reset && <p className="accountnote">{t("auth.loginIntro")}</p>}
      {configuration.status !== "configured" ? (
        <p role="status">
          {t(
            configuration.status === "missing"
              ? "auth.unavailable"
              : "auth.badConfig",
          )}
        </p>
      ) : auth.loading ? (
        <p role="status">{t("auth.loading")}</p>
      ) : (
        <>
          {auth.sessionError && (
            <div className="notice" role="alert">
              <p>{t(auth.sessionError)}</p>
              <button
                className="btn secondary"
                disabled={busy}
                onClick={auth.retrySession}
              >
                {t("auth.retry")}
              </button>
              {!auth.session && (
                <button
                  className="btn secondary"
                  disabled={busy}
                  onClick={onLogout}
                >
                  {t("auth.logout")}
                </button>
              )}
            </div>
          )}
          {signingOut && <p role="status">{t("auth.wait")}</p>}
          {auth.message && <p role="status">{t(auth.message)}</p>}
          {error && (
            <p className="formerror" role="alert">
              {t(error)}
            </p>
          )}
          {reset && auth.session && (
            <button className="link" type="button" disabled={busy} onClick={onLogout}>
              {t("auth.logout")}
            </button>
          )}
          {hasForm && (
            <>
              <form
                onSubmit={(e) => void submit(e)}
                aria-label={t("auth.form")}
              >
                <fieldset disabled={busy}>
                  {!reset && (
                    <div className="field">
                      <label htmlFor="auth-email">{t("auth.email")}</label>
                      <input
                        id="auth-email"
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={254}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  )}
                  {(reset || mode !== "forgot") && (
                    <div className="field">
                      <label htmlFor="auth-password">
                        {t(reset ? "auth.newPassword" : "auth.password")}
                      </label>
                      <input
                        ref={passwordField}
                        id="auth-password"
                        type="password"
                        required
                        minLength={reset ? 12 : undefined}
                        autoComplete={reset ? "new-password" : "current-password"}
                        aria-describedby={reset ? "auth-password-help" : undefined}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                  )}
                  {reset && (
                    <>
                      <p id="auth-password-help" className="accountnote">
                        {t("auth.passwordHelp")}
                      </p>
                      <div className="field">
                        <label htmlFor="auth-confirm">
                          {t("auth.confirmPassword")}
                        </label>
                        <input
                          id="auth-confirm"
                          type="password"
                          autoComplete="new-password"
                          required
                          minLength={12}
                          value={confirmation}
                          onChange={(e) => setConfirmation(e.target.value)}
                        />
                      </div>
                    </>
                  )}
                  <button className="btn" type="submit">
                    {t(
                      busy
                        ? "auth.wait"
                        : reset
                          ? "auth.savePassword"
                          : `auth.${mode}`,
                    )}
                  </button>
                </fieldset>
              </form>
              {!reset && (
                <div className="accountlinks">
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() => switchMode(mode === "login" ? "forgot" : "login")}
                  >
                    {t(mode === "login" ? "auth.forgot" : "auth.login")}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      <p className="legal-links"><a href="#help">{t("help.title")}</a></p>
    </section>
  );
}
