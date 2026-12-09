import { useEffect, useState } from "react";
import { Check, CircleCheck, RotateCcw, TriangleAlert } from "lucide-react";
import { useI18n } from "../ctx.tsx";
import type { Stage } from "../types.ts";
import { RouteArt } from "./Chrome.tsx";

export function IdlePanel() {
  const { t } = useI18n();
  return (
    <section className="card panel-center">
      <div className="ghost-pass" aria-hidden="true">
        <div><span className="shimmer" style={{ width: "70%" }} /><span className="shimmer" style={{ width: "92%", height: 26 }} /><span className="shimmer" style={{ width: "50%" }} /></div>
        <div><span className="shimmer" style={{ width: "80%" }} /><span className="shimmer" style={{ width: "60%" }} /></div>
      </div>
      <h2>{t("idle_title")}</h2>
      <p>{t("idle_sub")}</p>
      <ul className="benefits">
        {["idle_1", "idle_2", "idle_3"].map((k) => (
          <li key={k}><CircleCheck size={18} /> <span>{t(k)}</span></li>
        ))}
      </ul>
    </section>
  );
}

const STEPS = ["st_policy", "st_flights", "st_hotels", "st_transfer"] as const;

/**
 * Progress while the agent works. The server really reports only three moments: planning, verifying and
 * re-planning. The four sub-steps under "planning" advance on a timer to show what the agent is doing,
 * so they are indicative, not measured.
 */
export function LoadingPanel({ stage, sawReplan }: { stage: Stage; sawReplan: boolean }) {
  const { t } = useI18n();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setTick(0);
    if (stage === "verifying") return;
    const id = window.setInterval(() => setTick((n) => Math.min(n + 1, STEPS.length - 1)), 11000);
    return () => window.clearInterval(id);
  }, [stage]);

  type Row = { key: string; state: "pending" | "active" | "done" | "warn" };
  const rows: Row[] = [];
  if (sawReplan) rows.push({ key: "st_replan", state: stage === "replanning" ? "warn" : "done" });
  STEPS.forEach((key, i) => {
    const state = stage === "verifying" ? "done" : i < tick ? "done" : i === tick ? "active" : "pending";
    rows.push({ key, state });
  });
  rows.push({ key: "st_verify", state: stage === "verifying" ? "active" : "pending" });

  const doneCount = rows.filter((r) => r.state === "done").length + (stage === "verifying" ? 0.5 : 0);
  const pct = Math.min(96, Math.round((doneCount / rows.length) * 100) + 6);

  return (
    <section className="card panel-center" role="status" aria-live="polite">
      <RouteArt className="load-art" />
      <h2>{t("load_title")}</h2>
      <div className="progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      <ul className="steps">
        {rows.map((r) => (
          <li key={r.key} data-s={r.state}>
            <span className="dot" aria-hidden="true">
              {r.state === "done" ? <Check size={13} strokeWidth={3} /> : r.state === "warn" ? <TriangleAlert size={12} /> : null}
            </span>
            {t(r.key)}
          </li>
        ))}
      </ul>
      <p className="note">{t("load_note")}</p>
    </section>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <section className="card panel-center" role="alert">
      <span className="v-icon" style={{ color: "var(--bad)" }}><TriangleAlert size={28} /></span>
      <h2>{t("error_title")}</h2>
      <p>{t("error_hint")}</p>
      <code className="num" dir="ltr" style={{ fontSize: "0.8rem", color: "var(--faint)", wordBreak: "break-word" }}>{message}</code>
      <button type="button" className="btn btn-ghost" onClick={onRetry}><RotateCcw size={15} /> {t("try_again")}</button>
    </section>
  );
}
