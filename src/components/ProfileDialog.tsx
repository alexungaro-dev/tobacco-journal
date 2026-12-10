import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "../auth/client";
import { normalizeName, saveProfile, type ProfileNames } from "../auth/profile";
import { AccountDialog } from "./AccountDialog";
import { AccountExport } from "./AccountExport";
import { AccountDeletion } from "./AccountDeletion";

export function ProfileDialog({ owner, email, names, error, retry, saved, onClose, onDeleted }: {
  owner: string;
  email: string;
  names?: ProfileNames;
  error?: boolean;
  retry: () => void;
  saved: (owner: string, names: ProfileNames) => void;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const dirty = useRef(false);
  const saving = useRef(false);
  const deleting = useRef(false);

  function close() {
    if (!saving.current && !deleting.current && (!dirty.current || window.confirm(t("profile.discard")))) onClose();
  }

  return (
    <AccountDialog title={t("auth.account")} onClose={close}>
      <div className="field">
        <label htmlFor="profile-email">{t("auth.email")}</label>
        <input id="profile-email" readOnly value={email} />
      </div>
      {names ? (
        <NameForm owner={owner} names={names} dirty={dirty} saving={saving} saved={saved} retry={retry} />
      ) : error ? (
        <>
          <p role="alert">{t("profile.loadError")}</p>
          <button type="button" className="btn secondary" onClick={retry}>{t("profile.reload")}</button>
        </>
      ) : <p role="status">{t("auth.loading")}</p>}
      <p className="accountnote">{t("auth.localNotice")}</p>
      <AccountExport owner={owner} />
      <AccountDeletion owner={owner} deleting={deleting} onDeleted={onDeleted} />
    </AccountDialog>
  );
}

function NameForm({ owner, names, dirty, saving, saved, retry }: {
  owner: string;
  names: ProfileNames;
  dirty: { current: boolean };
  saving: { current: boolean };
  saved: (owner: string, names: ProfileNames) => void;
  retry: () => void;
}) {
  const { t } = useTranslation();
  const [baseline, setBaseline] = useState(names);
  const [given, setGiven] = useState(names.given_name ?? "");
  const [family, setFamily] = useState(names.family_name ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const changed = given !== (baseline.given_name ?? "") || family !== (baseline.family_name ?? "");
  const active = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      dirty.current = false;
      saving.current = false;
    };
  }, [dirty, saving]);

  useEffect(() => {
    dirty.current = changed;
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed, dirty]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase || saving.current || !changed) return;
    setNotice("");
    setError("");
    let next: ProfileNames;
    try {
      next = { given_name: normalizeName(given), family_name: normalizeName(family) };
    } catch {
      setError("profile.invalidName");
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const result = await saveProfile(supabase, owner, baseline, next);
      if (!active.current) return;
      if (!result) {
        setError("profile.conflict");
        return;
      }
      setBaseline(result);
      setGiven(result.given_name ?? "");
      setFamily(result.family_name ?? "");
      saved(owner, result);
      setNotice("profile.saved");
    } catch {
      if (active.current) setError("profile.saveError");
    } finally {
      if (active.current) {
        saving.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label htmlFor="profile-given">{t("profile.given")}</label>
        <input id="profile-given" autoComplete="given-name" disabled={busy} value={given}
          onChange={(event) => { setGiven(event.target.value); setNotice(""); }} />
      </div>
      <div className="field">
        <label htmlFor="profile-family">{t("profile.family")}</label>
        <input id="profile-family" autoComplete="family-name" disabled={busy} value={family}
          onChange={(event) => { setFamily(event.target.value); setNotice(""); }} />
      </div>
      {error && <p role="alert" className="formerror">{t(error)}</p>}
      {notice && <p role="status">{t(notice)}</p>}
      <div className="actions">
        <button type="submit" className="btn" disabled={busy || !changed}>
          {t(busy ? "auth.wait" : "profile.save")}
        </button>
        {error === "profile.conflict" && (
          <button type="button" className="btn secondary" onClick={() => {
            if (window.confirm(t("profile.discard"))) retry();
          }}>{t("profile.reload")}</button>
        )}
      </div>
    </form>
  );
}
