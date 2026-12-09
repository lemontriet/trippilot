import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { I18nContext } from "./ctx.tsx";
import { translator } from "./i18n.ts";
import { addDays, formatNumber, todayIso } from "./format.ts";
import { validateForm } from "./validate.ts";
import { ValidationFailed, loadMeta, planTrip } from "./api.ts";
import type { FieldErrors, FormState, Lang, PlanResult, Stage } from "./types.ts";
import { Background, Hero, Topbar } from "./components/Chrome.tsx";
import { TripForm } from "./components/TripForm.tsx";
import { ErrorPanel, IdlePanel, LoadingPanel } from "./components/Panels.tsx";
import { Results, type Snapshot } from "./components/Results.tsx";

const FALLBACK_CURRENCIES = ["USD", "EUR", "GBP", "AED", "SAR", "QAR", "SGD", "INR", "EGP", "TRY"];
const FORM_KEY = "trippilot.form";
const LANG_KEY = "trippilot.lang";

const blankForm = (): FormState => ({
  travelerName: "", homeAirport: "", origin: "", destination: "", hotelLocation: "",
  currency: "USD", budget: "", hotelCap: "", cabinPolicy: "economy", cabin: "economy",
  departure: addDays(todayIso(), 30), nights: "3",
});

/** Restore the last form from this browser, keeping the departure date valid. */
function loadForm(): FormState {
  try {
    const saved = JSON.parse(localStorage.getItem(FORM_KEY) ?? "null") as Partial<FormState> | null;
    const form = { ...blankForm(), ...(saved ?? {}) };
    if (form.departure < todayIso()) form.departure = addDays(todayIso(), 30);
    return form;
  } catch {
    return blankForm();
  }
}

function loadLang(): Lang {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === "en" || saved === "ar") return saved;
  return navigator.language.toLowerCase().startsWith("ar") ? "ar" : "en";
}

/** API field names (snake_case) to form field names. */
const FIELD: Record<string, keyof FormState> = {
  traveler_name: "travelerName", home_airport: "homeAirport", origin: "origin", destination: "destination",
  hotel_location: "hotelLocation",
};
const LABEL_KEY: Record<string, string> = {
  traveler_name: "traveler_name", home_airport: "home_airport", origin: "origin", destination: "destination",
  hotel_location: "hotel_location",
};

type Phase = "idle" | "loading" | "done" | "error";

export default function App() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [form, setForm] = useState<FormState>(loadForm);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [currencies, setCurrencies] = useState<string[]>(FALLBACK_CURRENCIES);
  const [phase, setPhase] = useState<Phase>("idle");
  const [stage, setStage] = useState<Stage>("planning");
  const [sawReplan, setSawReplan] = useState(false);
  const [result, setResult] = useState<{ data: PlanResult; snap: Snapshot } | null>(null);
  const [errorText, setErrorText] = useState("");
  const outRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const t = useMemo(() => translator(lang), [lang]);
  const ctx = useMemo(() => ({ lang, t, num: (n: number, d?: number) => formatNumber(lang, n, d) }), [lang, t]);

  // Language drives the document language and direction, so the whole layout mirrors for Arabic.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    localStorage.setItem(LANG_KEY, lang);
  }, [lang]);

  useEffect(() => { localStorage.setItem(FORM_KEY, JSON.stringify(form)); }, [form]);

  useEffect(() => {
    loadMeta().then((m) => setCurrencies(m.currencies)).catch(() => { /* keep the built-in list */ });
  }, []);

  const change = useCallback((patch: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    // Editing a field clears its own error.
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(patch) as (keyof FormState)[]) delete next[k];
      return next;
    });
  }, []);

  const scrollToResults = () => {
    if (window.matchMedia("(max-width: 1000px)").matches) outRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const submit = useCallback(async () => {
    const found = validateForm(form, currencies, t);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      const first = Object.keys(found)[0];
      document.getElementById(first)?.focus();
      return;
    }
    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;
    setPhase("loading");
    setStage("planning");
    setSawReplan(false);
    setResult(null);
    scrollToResults();
    try {
      const data = await planTrip(form, lang, (s) => { setStage(s); if (s === "replanning") setSawReplan(true); }, ctl.signal);
      setResult({
        data,
        snap: {
          travelerName: form.travelerName.trim(), homeAirport: form.homeAirport.trim(), budget: Number(form.budget),
          currency: form.currency, departure: form.departure, nights: Number(form.nights), cabinPolicy: form.cabinPolicy,
        },
      });
      setPhase("done");
      scrollToResults();
    } catch (e) {
      if (ctl.signal.aborted) return;
      if (e instanceof ValidationFailed) {
        // The server's rules caught something the page did not: show it on the matching field.
        const mapped: FieldErrors = {};
        for (const { code, field } of e.errors) {
          const key = FIELD[field];
          const msg = t(code, { field: LABEL_KEY[field] ? t(LABEL_KEY[field]) : "" });
          if (key) mapped[key] = msg; else mapped.form = msg;
        }
        setErrors(mapped);
        setPhase("idle");
      } else {
        setErrorText(e instanceof Error ? e.message : String(e));
        setPhase("error");
      }
    }
  }, [form, currencies, lang, t]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setForm(blankForm());
    setErrors({});
    setResult(null);
    setPhase("idle");
  }, []);

  return (
    <I18nContext.Provider value={ctx}>
      <Background />
      <div className="shell">
        <Topbar lang={lang} onLang={setLang} />
        <Hero />
        <main className="grid">
          <TripForm form={form} errors={errors} busy={phase === "loading"} currencies={currencies}
            onChange={change} onSubmit={submit} onReset={reset} />
          <div ref={outRef} style={{ scrollMarginTop: 16 }}>
            <AnimatePresence mode="wait">
              <motion.div key={phase} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
                {phase === "idle" && <IdlePanel />}
                {phase === "loading" && <LoadingPanel stage={stage} sawReplan={sawReplan} />}
                {phase === "error" && <ErrorPanel message={errorText} onRetry={submit} />}
                {phase === "done" && result && <Results data={result.data} snap={result.snap} />}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
        <footer className="footer">{t("footer")}</footer>
      </div>
    </I18nContext.Provider>
  );
}
