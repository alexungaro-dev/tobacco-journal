import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { APP_NAME } from "../config";

export function PublicPage({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, []);
  return (
    <main className="shell public-page">
      <h1 tabIndex={-1} ref={heading}>{title}</h1>
      {children}
      <a href="#">{t("legal.back", { appName: APP_NAME })}</a>
    </main>
  );
}
