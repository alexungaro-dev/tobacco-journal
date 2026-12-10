import { HelpPage } from "./components/HelpPage";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { APP_NAME, MODULES, type Module } from "./config";
import { LANGUAGE_KEY } from "./i18n";
import { useAuthContext } from "./auth/AuthContext";
import { TobaccoCatalogue } from "./components/TobaccoCatalogue";
import { AccountMenu, type AccountPanel } from "./components/AccountMenu";
import { ProfileDialog } from "./components/ProfileDialog";
import { LegalLinks, LegalPage } from "./components/LegalPage";
import { useProfileNames } from "./auth/useProfileNames";
import { profileInitials } from "./auth/profile";
import { StockAlertPreferences } from "./components/StockAlerts";
import type { Catalogue } from "./data/smokingJournal";
import { CloudCatalogue } from "./components/CloudCatalogue";
import logoSmall from "./assets/brand/logo-480.webp";
import logoMedium from "./assets/brand/logo-720.webp";
import logoLarge from "./assets/brand/logo-960.webp";

const DashboardView = lazy(() =>
  import("./components/DashboardView").then((m) => ({
    default: m.DashboardView,
  })),
);
const SmokingJournalView = lazy(() =>
  import("./components/SmokingJournalView").then((m) => ({
    default: m.SmokingJournalView,
  })),
);
const CigarCatalogue = lazy(() =>
  import("./components/CigarCatalogue").then((m) => ({
    default: m.CigarCatalogue,
  })),
);
const Account = lazy(() =>
  import("./components/Account").then((m) => ({ default: m.Account })),
);
function currentModule(hash: string): Module {
  const value = hash.slice(1).split("/")[0];
  return MODULES.includes(value as Module) ? (value as Module) : "dashboard";
}

function recordId(hash: string, prefix: string) {
  if (!hash.startsWith(prefix)) return undefined;
  try {
    return decodeURIComponent(hash.slice(prefix.length));
  } catch {
    return "";
  }
}

function diaryShortcut(hash: string) {
  if (hash === "#diary/new") return { create: true } as const;
  const sessionId = recordId(hash, "#diary/session/");
  if (sessionId !== undefined) return { sessionId };
}
export default function App() {
  const { t, i18n } = useTranslation();
  const auth = useAuthContext();
  const [hash, setHash] = useState(() => location.hash);
  const legal = hash === "#privacy" ? "privacy" : hash === "#disclaimer" ? "disclaimer" : undefined;
  const help = hash === "#help";
  const publicPage = !!legal || help;
  const module = currentModule(hash);
  const targetId = recordId(hash, `#${module}/item/`);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLElement>(null);
  const logoutPending = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const [panel, setPanel] = useState<{ owner: string; view: AccountPanel }>();
  const signedIn = !auth.loading && !auth.sessionError && !auth.recovery
    ? auth.session
    : null;
  const owner = signedIn?.user.id;
  const personalProfile = useProfileNames(auth.profileReady ? owner : undefined);
  const names = personalProfile.current?.names;
  const activePanel = panel?.owner === owner ? panel?.view : undefined;

  useEffect(() => {
    setPanel(undefined);
    if (owner) content.current?.focus();
  }, [owner]);

  function closePanel() {
    setPanel(undefined);
    requestAnimationFrame(() => menuTrigger.current?.focus());
  }

  async function logout() {
    if (logoutPending.current) return;
    logoutPending.current = true;
    setSigningOut(true);
    setPanel(undefined);
    auth.setMessage("");
    try {
      await auth.signOut();
      auth.finishRecovery();
    } catch {
      // useAuth exposes a translated session error and the retry controls.
    } finally {
      logoutPending.current = false;
      setSigningOut(false);
    }
  }
  const shortcut = useMemo(() => diaryShortcut(hash), [hash]);
  const cached = useRef<{ owner: string; catalogue: Catalogue } | undefined>(
    undefined,
  );
  const rememberCatalogue = useCallback(
    (owner: string, catalogue: Catalogue) => {
      cached.current = { owner, catalogue };
    },
    [],
  );
  const clearShortcut = useCallback(() => {
    history.replaceState(history.state, "", "#diary");
    setHash("#diary");
  }, []);
  useEffect(() => {
    if (!auth.session || module !== "diary") cached.current = undefined;
  }, [auth.session?.user.id, module]);
  useEffect(() => {
    const listener = () => setHash(location.hash);
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  useEffect(() => {
    document.documentElement.lang = i18n.language;
    document.title = `${APP_NAME} — ${t(help ? "help.title" : legal ? `legal.${legal}` : signedIn ? `nav.${module}` : "auth.login")}`;
  }, [i18n.language, help, legal, module, signedIn, t]);
  function navigate(next: Module) {
    location.hash = next;
    setHash(location.hash);
  }
  return (
    <>
      <header className="top">
        <div className="topinner">
          <div className="top-brand">
            {signedIn ? (
              <div className="brand-wordmark">
                <img src="/favicon.png" width={24} height={24} alt="" />
                <span>{APP_NAME}</span>
              </div>
            ) : publicPage && (
              <div className="brand">{APP_NAME}</div>
            )}
            {(signedIn || publicPage) && <div className="tagline">{t("brandSubtitle")}</div>}
          </div>
          <div className="toptools">
            <select
              className="language"
              aria-label={t("language")}
              value={i18n.resolvedLanguage}
              onChange={(e) => {
                const language = e.target.value;
                void i18n.changeLanguage(language);
                try {
                  localStorage.setItem(LANGUAGE_KEY, language);
                } catch {
                  /* App remains usable when preferences cannot be saved. */
                }
              }}
            >
              <option value="it">IT</option>
              <option value="en">EN</option>
            </select>
            {signedIn ? (
              <AccountMenu
                key={signedIn.user.id}
                trigger={menuTrigger}
                preferencesReady={auth.profileReady}
                initials={names ? profileInitials(names, i18n.resolvedLanguage || "it") : ""}
                onHelp={() => { setPanel(undefined); location.hash = "#help"; }}
                onPrivacy={() => { setPanel(undefined); location.hash = "#privacy"; }}
                onDisclaimer={() => { setPanel(undefined); location.hash = "#disclaimer"; }}
                onPanel={(view) => {
                  if (publicPage) location.hash = "#dashboard";
                  setPanel({ owner: signedIn.user.id, view });
                }}
                onLogout={() => void logout()}
              />
            ) : null}
          </div>
        </div>
      </header>
      {legal && <LegalPage document={legal} />}
      {help && <HelpPage signedIn={!!signedIn} />}
      {signedIn ? (
        <main hidden={publicPage} className="shell" ref={content} tabIndex={-1}>
          <nav className="nav" aria-label={t("sections")}>
            {MODULES.map((m) => (
              <button
                key={m}
                className={module === m ? "active" : ""}
                aria-current={module === m ? "page" : undefined}
                onClick={() => navigate(m)}
              >
                {t(`nav.${m}`)}
              </button>
            ))}
          </nav>
          {auth.message && (
            <p
              role="status"
              className={auth.message === "auth.signedIn" ? "visually-hidden" : "auth-message"}
            >
              {t(auth.message)}
            </p>
          )}
          {auth.profileReady ? (
            <StockAlertPreferences
              key={signedIn.user.id}
              owner={signedIn.user.id}
              settingsOpen={activePanel === "preferences"}
              onSettingsClose={closePanel}
            >
              {module === "pipes" ? (
                <CloudCatalogue
                  userId={signedIn.user.id}
                  email={signedIn.user.email || ""}
                  onSessionLost={auth.invalidateSession}
                  targetId={targetId}
                />
              ) : module === "dashboard" ? (
                <Suspense
                  fallback={<p role="status">{t("dashboard.loading")}</p>}
                >
                  <DashboardView
                    owner={signedIn.user.id}
                    onSessionLost={auth.invalidateSession}
                    rememberCatalogue={rememberCatalogue}
                  />
                </Suspense>
              ) : module === "diary" ? (
                <Suspense
                  fallback={<p role="status">{t("diary.working")}</p>}
                >
                  <SmokingJournalView
                    userId={signedIn.user.id}
                    email={signedIn.user.email || ""}
                    onSessionLost={auth.invalidateSession}
                    shortcut={shortcut}
                    onShortcutOpened={clearShortcut}
                    initialCatalogue={
                      cached.current?.owner === signedIn.user.id
                        ? cached.current.catalogue
                        : undefined
                    }
                  />
                </Suspense>
              ) : module === "cigars" ? (
                <Suspense
                  fallback={<p role="status">{t("cigars.working")}</p>}
                >
                  <CigarCatalogue
                    targetId={targetId}
                    userId={signedIn.user.id}
                    email={signedIn.user.email || ""}
                    onSessionLost={auth.invalidateSession}
                  />
                </Suspense>
              ) : (
                <TobaccoCatalogue
                  targetId={targetId}
                  userId={signedIn.user.id}
                  email={signedIn.user.email || ""}
                  onSessionLost={auth.invalidateSession}
                />
              )}
            </StockAlertPreferences>
          ) : auth.profileError ? (
            <div className="notice">
              <p role="alert">{t("auth.errors.profile")}</p>
              <button className="btn secondary" type="button" onClick={auth.retryProfile}>
                {t("auth.retryProfile")}
              </button>
            </div>
          ) : (
            <p role="status">{t("cloud.preparing")}</p>
          )}
        </main>
      ) : (
        <main hidden={publicPage} className="shell auth-shell">
          {!publicPage && !auth.loading && (
            <div className="auth-brand">
              <img
                className="auth-logo"
                src={logoSmall}
                srcSet={`${logoSmall} 480w, ${logoMedium} 720w, ${logoLarge} 960w`}
                sizes="(min-width: 860px) 540px, (min-width: 470px) 420px, calc(100vw - 32px)"
                width={960}
                height={640}
                alt={APP_NAME}
              />
              <div className="auth-brand-copy">
                <p className="auth-brand-subtitle">{t("brandSubtitle")}</p>
                <p>{t("authBrandCategories")}</p>
                <p>{t("authBrandFeatures")}</p>
              </div>
            </div>
          )}
          <Suspense fallback={<p role="status">{t("auth.loading")}</p>}>
            <Account
              key={auth.recovery ? auth.session?.user.id ?? "recovery" : "guest"}
              signingOut={signingOut}
              onLogout={() => void logout()}
            />
          </Suspense>
        </main>
      )}
      {signedIn && activePanel === "account" && (
        <ProfileDialog key={signedIn.user.id} owner={signedIn.user.id}
          email={signedIn.user.email ?? ""} names={names}
          error={personalProfile.current?.error || auth.profileError}
          retry={auth.profileReady ? personalProfile.retry : auth.retryProfile}
          saved={personalProfile.saved} onClose={closePanel} onDeleted={() => void logout()} />
      )}
      {(!signedIn || publicPage) && <LegalLinks />}
    </>
  );
}
