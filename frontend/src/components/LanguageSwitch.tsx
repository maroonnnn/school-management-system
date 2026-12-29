import { isEnglish, setLanguage } from "../i18n";

/**
 * Arabic / English toggle. Switching reloads the page (see i18n.ts).
 * Each label is written in its own language on purpose, so this file is skipped by scripts/i18n-wrap.mjs.
 */
export default function LanguageSwitch({ className = "btn btn-sm btn-outline-light" }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => setLanguage(isEnglish ? "ar" : "en")}
      lang={isEnglish ? "ar" : "en"} title={isEnglish ? "التبديل إلى العربية" : "Switch to English"}>
      <i className="bi bi-translate me-1 ms-1" aria-hidden="true"></i><span className="lang-label">{isEnglish ? "العربية" : "English"}</span>
    </button>
  );
}
