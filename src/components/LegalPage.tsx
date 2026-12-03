import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

export type LegalDocument = "privacy" | "disclaimer";

export function LegalLinks() {
  const { t } = useTranslation();
  return (
    <footer className="shell legal-links" aria-label={t("legal.links")}>
      <a href="#privacy">{t("legal.privacy")}</a>
      <a href="#disclaimer">{t("legal.disclaimer")}</a>
    </footer>
  );
}

export function LegalPage({ document }: { document: LegalDocument }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, [document]);
  const sections = t(`legal.${document}Sections`, { returnObjects: true }) as Array<{ title: string; text: string }>;
  return (
    <main className="shell legal-page">
      <h1 tabIndex={-1} ref={heading}>{t(`legal.${document}`)}</h1>
      <p role="note">{t("legal.draft")}</p>
      {sections.map(({ title, text }) => <section key={title}><h2>{title}</h2><p>{text}</p></section>)}
      <a href="#">{t("legal.back")}</a>
    </main>
  );
}
