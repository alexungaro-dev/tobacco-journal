import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { MODULES, type Module } from "../config";
import { PublicPage } from "./PublicPage";

const topics = [...MODULES, "stock", "backup", "account", "privacy"] as const;
const destinations: Partial<Record<(typeof topics)[number], Module>> = {
  dashboard: "dashboard",
  pipes: "pipes",
  tobaccos: "tobaccos",
  cigars: "cigars",
  diary: "diary",
  stock: "dashboard",
};

function searchable(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function HelpPage({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const inputId = useId();
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);
  const matches = topics.map((id) => {
    const title = t(`help.topics.${id}.title`);
    const paragraphs = t(`help.topics.${id}.paragraphs`, { returnObjects: true }) as string[];
    return { id, title, paragraphs, text: searchable([title, ...paragraphs].join(" ")) };
  }).filter(({ text }) => terms.every((term) => text.includes(term)));

  return (
    <PublicPage title={t("help.title")}>
      <div className="field help-search">
        <label htmlFor={inputId}>{t("help.search")}</label>
        <input id={inputId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <p role="status">{t("help.results", { count: matches.length })}</p>
      <div className="help-topics">
        {matches.map(({ id, title, paragraphs }) => {
          const destination = destinations[id];
          return (
            <details key={`${id}:${terms.join(" ")}`} open={terms.length > 0}>
              <summary>{title}</summary>
              {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              {destination && signedIn && (
                <p><a href={`#${destination}`}>{t("help.openSection", { section: t(`nav.${destination}`) })}</a></p>
              )}
              {id === "privacy" && (
                <p className="legal-links">
                  <a href="#privacy">{t("legal.privacy")}</a>
                  <a href="#disclaimer">{t("legal.disclaimer")}</a>
                </p>
              )}
            </details>
          );
        })}
      </div>
    </PublicPage>
  );
}
