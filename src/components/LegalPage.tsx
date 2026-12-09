import { APP_NAME } from "../config";
import { PublicPage } from "./PublicPage";
import { useTranslation } from "react-i18next";

export type LegalDocument = "privacy" | "disclaimer";
const privacyEmail = "alexungaro.dev@gmail.com";

export function LegalLinks() {
  const { t } = useTranslation();
  return (
    <footer className="shell legal-links" aria-label={t("legal.links", { appName: APP_NAME })}>
      <span className="footer-brand">{APP_NAME}</span>
      <a href="#privacy">{t("legal.privacy")}</a>
      <a href="#disclaimer">{t("legal.disclaimer")}</a>
    </footer>
  );
}

export function LegalPage({ document }: { document: LegalDocument }) {
  const { t } = useTranslation();
  const sections = t(`legal.${document}Sections`, { returnObjects: true }) as Array<{ title: string; text: string }>;
  const pendingItems = t("legal.pendingItems", { returnObjects: true }) as string[];
  return (
    <PublicPage key={document} title={t(`legal.${document}`)}>
      {document === "privacy" && (
        <section>
          <p role="note">{t("legal.draft")}</p>
          <h2>{t("legal.contactTitle")}</h2>
          <p>{t("legal.contactText")}</p>
          <p>
            {t("legal.contactLabel")}{" "}
            <a href={`mailto:${privacyEmail}`}>{privacyEmail}</a>
          </p>
        </section>
      )}
      {sections.map(({ title, text }) => <section key={title}><h2>{title}</h2><p>{text}</p></section>)}
      {document === "privacy" && (
        <section>
          <h2>{t("legal.pendingTitle")}</h2>
          <ul>{pendingItems.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      )}
    </PublicPage>
  );
}
