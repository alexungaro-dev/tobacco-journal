import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "../auth/client";
import { accountExport } from "../data/accountExport";
import { CloudError, cloudErrorKey } from "../data/pipeMapping";
import { downloadJson } from "../data/storage";

export function AccountExport({ owner }: { owner: string }) {
  const { t } = useTranslation();
  const running = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => running.current?.abort(), [owner]);

  async function exportData() {
    if (!supabase || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError("");
    try {
      const json = await accountExport(supabase, owner, controller.signal);
      controller.signal.throwIfAborted();
      downloadJson(json, `tobacodex-personal-data-${new Date().toISOString().slice(0, 10)}.json`);
    } catch (reason) {
      if (!controller.signal.aborted) {
        const key = cloudErrorKey(reason);
        setError(
          key === "cloud.errors.session" ? "accountExport.session" :
          reason instanceof CloudError && key === "accountExport.tooLarge" ? key :
          "accountExport.failed",
        );
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      controller.abort();
      running.current = null;
    }
  }

  return (
    <div>
      <p className="accountnote">{t("accountExport.description")}</p>
      <button type="button" className="btn secondary" disabled={busy || !supabase}
        onClick={() => void exportData()}>
        {t("accountExport.action")}
      </button>
      <div aria-live="polite">{busy && t("accountExport.working")}</div>
      {error && <p role="alert" className="formerror">{t(error)}</p>}
    </div>
  );
}
