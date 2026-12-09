import { BadgeCheck, Plane, Route, ShieldCheck, Wallet } from "lucide-react";
import { useI18n } from "../ctx.tsx";
import type { Lang } from "../types.ts";

export function Background() {
  return (
    <div className="bg" aria-hidden="true">
      <span className="blob b1" />
      <span className="blob b2" />
      <span className="blob b3" />
    </div>
  );
}

export function Topbar({ lang, onLang }: { lang: Lang; onLang: (l: Lang) => void }) {
  const { t } = useI18n();
  return (
    <header className="topbar">
      <div className="logo">
        <span className="logo-mark"><Plane size={22} strokeWidth={2.4} /></span>
        {t("brand")}
      </div>
      <div className="lang" role="group" aria-label={t("lang_label")}>
        <button type="button" aria-pressed={lang === "en"} onClick={() => onLang("en")} lang="en">English</button>
        <button type="button" aria-pressed={lang === "ar"} onClick={() => onLang("ar")} lang="ar">العربية</button>
      </div>
    </header>
  );
}

/** Decorative flight arc. The plane follows the dashed path forever. */
export function RouteArt({ className }: { className?: string }) {
  const path = "M30 180 C 150 20, 360 20, 490 150";
  return (
    <svg className={className} viewBox="0 0 520 220" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="arc-g" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#c084fc" />
        </linearGradient>
      </defs>
      <path d={path} stroke="url(#arc-g)" strokeWidth="2.5" strokeDasharray="2 10" strokeLinecap="round" />
      <circle className="ping" cx="30" cy="180" r="9" fill="#38bdf8" opacity=".35" />
      <circle cx="30" cy="180" r="6" fill="#38bdf8" />
      <circle className="ping" cx="490" cy="150" r="9" fill="#c084fc" opacity=".35" style={{ animationDelay: "1.2s" }} />
      <circle cx="490" cy="150" r="6" fill="#c084fc" />
      <g>
        <path d="M-15 -10 L16 0 L-15 10 L-8 0 Z" fill="#fff" />
        <animateMotion dur="7s" repeatCount="indefinite" rotate="auto" path={path} />
      </g>
    </svg>
  );
}

export function Hero() {
  const { t } = useI18n();
  const pills = [
    [ShieldCheck, "pill_policy"], [Wallet, "pill_budget"], [Route, "pill_transfer"], [BadgeCheck, "pill_bilingual"],
  ] as const;
  return (
    <section className="hero">
      <RouteArt className="route-art" />
      <div className="hero-copy">
        <span className="eyebrow"><Plane size={14} /> {t("hero_eyebrow")}</span>
        <h1>
          {t("hero_title_1")} <span className="grad">{t("hero_title_2")}</span>
        </h1>
        <p className="sub">{t("hero_sub")}</p>
        <div className="pills">
          {pills.map(([Icon, key]) => (
            <span className="pill" key={key}><Icon size={16} /> {t(key)}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
