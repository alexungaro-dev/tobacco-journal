import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { useTranslation } from "react-i18next";
import { supabase } from "../auth/client";

export function AccountDeletion({ owner, deleting, onDeleted }: {
  owner: string;
  deleting: { current: boolean };
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const controller = useRef<AbortController | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const keyword = t("accountDeletion.keyword");

  useLayoutEffect(() => () => controller.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase || deleting.current || confirmation.trim() !== keyword) return;
    const run = new AbortController();
    controller.current = run;
    deleting.current = true;
    setBusy(true);
    setError("");
    try {
      // Each request is bounded. An interrupted or longer deletion can be
      // resumed from Account with the same signed-in identity.
      for (let attempt = 0; attempt < 20; attempt++) {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        run.signal.throwIfAborted();
        if (sessionError || !session || session.user.id !== owner) {
          setError("accountDeletion.session");
          return;
        }

        const { data, error: responseError, response } = await supabase.functions.invoke<{ status: string }>("delete-account", {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: { confirm: "delete-account" },
          signal: run.signal,
          timeout: 55_000,
        });
        run.signal.throwIfAborted();
        if (responseError) {
          setError(responseError instanceof FunctionsHttpError && responseError.context.status === 401
            ? "accountDeletion.session" : "accountDeletion.retry");
          return;
        }
        if (response?.status === 200 && data?.status === "deleted") {
          const { data: latest } = await supabase.auth.getSession();
          run.signal.throwIfAborted();
          if (!latest.session || latest.session.user.id === owner) onDeleted();
          return;
        }
        if (response?.status !== 202 || data?.status !== "pending") break;
      }
      setError("accountDeletion.retry");
    } catch {
      if (!run.signal.aborted) setError("accountDeletion.retry");
    } finally {
      deleting.current = false;
      controller.current = null;
      if (!run.signal.aborted) setBusy(false);
    }
  }

  return (
    <details className="account-deletion">
      <summary>{t("accountDeletion.title")}</summary>
      <p className="accountnote" id={`${id}-notice`}>{t("accountDeletion.notice")}</p>
      <form aria-describedby={`${id}-notice`} onSubmit={(event) => void submit(event)}>
        <div className="field">
          <label htmlFor={id}>{t("accountDeletion.confirm", { keyword })}</label>
          <input id={id} value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
            autoComplete="off" spellCheck={false} disabled={busy} />
        </div>
        <button type="submit" className="btn danger" disabled={busy || confirmation.trim() !== keyword}>
          {t("accountDeletion.action")}
        </button>
        <div aria-live="polite">{busy && t("accountDeletion.working")}</div>
        {error && <p className="formerror" role="alert">{t(error)}</p>}
      </form>
    </details>
  );
}
