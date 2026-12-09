import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { motion } from "framer-motion";
import {
  Building2, Bus, CarTaxiFront, CircleCheck, CircleX, ChevronDown, Coffee, FlaskConical, Footprints, Luggage,
  MapPin, Plane, Repeat, ShieldAlert, ShieldCheck, ShieldQuestionMark, Star, TrainFront, TriangleAlert, type LucideIcon,
} from "lucide-react";
import { Money, useCountUp, useI18n } from "../ctx.tsx";
import { addDays, formatDate, splitDuration } from "../format.ts";
import type { Check, CabinPolicy, Flight, Hotel, PlanResult, Transfer } from "../types.ts";

/** The request values the result needs, captured at submit time so later edits do not change the result. */
export interface Snapshot {
  travelerName: string;
  homeAirport: string;
  budget: number;
  currency: string;
  departure: string;
  nights: number;
  cabinPolicy: CabinPolicy;
}

const Reveal = ({ delay = 0, children }: { delay?: number; children: ReactNode }) => (
  <motion.section initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}>
    {children}
  </motion.section>
);

/* ───── Compliance verdict ───── */
function checkText(c: Check, t: ReturnType<typeof useI18n>["t"], num: ReturnType<typeof useI18n>["num"]): string {
  const v = c.values;
  if (c.rule === "cabin") return t(c.ok ? "check_cabin_ok" : "check_cabin_bad", { cabin: t(`cabin_${v.cabin}`), name: v.name, hours: v.hours });
  if (c.rule === "hotel_cap") return t(c.ok ? "check_hotel_ok" : "check_hotel_bad", { rate: num(Number(v.rate)), cap: num(Number(v.cap)), cur: v.cur });
  return t("check_missing", { kind: t(`kind_${v.kind}`) });
}

function Verdict({ data, snap }: { data: PlanResult; snap: Snapshot }) {
  const { t, num } = useI18n();
  const status = data.verdict.status;
  const Icon: LucideIcon = status === "compliant" ? ShieldCheck : status === "non_compliant" ? ShieldAlert : ShieldQuestionMark;
  return (
    <div className={`card verdict ${status}`}>
      <span className="v-icon"><Icon size={28} /></span>
      <div>
        <h2>{t(`v_${status}`)}</h2>
        <p className="vsub">{t(`v_${status}_sub`)}</p>
        <div className="chips" style={{ marginTop: 12 }}>
          <span className="chip">{t("traveler_chip", { name: snap.travelerName, home: snap.homeAirport })}</span>
          {data.replanned && <span className="chip warn"><Repeat size={14} /> {t("replanned")}</span>}
        </div>
        {data.verdict.checks.length > 0 && (
          <ul className="checks">
            {data.verdict.checks.map((c, i) => (
              <li key={i} className={c.ok ? "ok" : "no"}>
                {c.ok ? <CircleCheck size={18} /> : <CircleX size={18} />}
                <span>{checkText(c, t, num)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="foot">{t("policy_source")}</p>
      </div>
    </div>
  );
}

/* ───── Cost and budget ───── */
const COLORS = ["#38bdf8", "#818cf8", "#c084fc", "#34d399", "#fbbf24"];

function Cost({ data, snap }: { data: PlanResult; snap: Snapshot }) {
  const { t, num } = useI18n();
  const total = data.total ?? 0;
  const shown = useCountUp(total);
  const cur = data.currency || snap.currency;
  const diff = snap.budget - total;
  const scale = Math.max(total, snap.budget) || 1;

  if (data.total === null) {
    return <div className="card"><p className="chip warn"><TriangleAlert size={14} /> {t("no_total")}</p></div>;
  }
  return (
    <div className="card">
      <div className="card-title"><h3>{t("total")}</h3></div>
      <div className="cost-top">
        <div className="cost-total num" dir="ltr">{num(shown)}<small>{cur}</small></div>
        <div className="cost-budget">
          <div className="cost-label">{t("budget_label")}</div>
          <b className="num" dir="ltr">{num(snap.budget)} {snap.currency}</b>
        </div>
      </div>
      <div className="meter" role="img" aria-label={`${num(total)} / ${num(snap.budget)} ${cur}`}>
        {data.breakdown.map((b, i) => (
          <span key={i} className="seg-bar" style={{ width: `${(b.amount / scale) * 100}%`, background: COLORS[i % COLORS.length] }} />
        ))}
        <span className="mark" data-label={t("budget_label")} style={{ insetInlineStart: `${(snap.budget / scale) * 100}%` }} />
      </div>
      <ul className="legend">
        {data.breakdown.map((b, i) => (
          <li key={i}><i style={{ background: COLORS[i % COLORS.length] }} /> <span>{b.label}</span><span className="amt"><Money amount={b.amount} cur={cur} /></span></li>
        ))}
      </ul>
      {cur !== snap.currency ? (
        <p className="status over" style={{ background: "rgba(251,191,36,.1)", borderColor: "rgba(251,191,36,.4)", color: "#ffe0a0" }}>
          <TriangleAlert size={18} /> {t("currency_mismatch", { cur, req: snap.currency })}
        </p>
      ) : diff >= 0 ? (
        <p className="status ok"><CircleCheck size={20} /> {t("within_budget", { amount: num(diff), cur })}</p>
      ) : (
        <p className="status over"><CircleX size={20} /> {t("over_budget", { amount: num(-diff), cur })}</p>
      )}
    </div>
  );
}

/* ───── Flight boarding pass ───── */
function Duration({ minutes }: { minutes: number }) {
  const { t } = useI18n();
  const { h, m } = splitDuration(minutes);
  return <span className="num" dir="ltr">{h} {t("hour_short")} {m} {t("min")}</span>;
}

function FlightPass({ flight, cabin, snap }: { flight: Flight; cabin: string; snap: Snapshot }) {
  const { t, lang, num } = useI18n();
  const stopsText = flight.stops === 0 ? t("nonstop") : flight.stops === 1 ? t("stops_n", { n: 1 }) : t("stops_other", { n: flight.stops });
  return (
    <div className="card pass">
      <div className="pass-main">
        <div className="card-title" style={{ marginBottom: 6 }}><h3><Plane size={15} /> {t("flight")}</h3></div>
        <div className="pass-meta">
          <b>{flight.airline}</b><span className="num" dir="ltr">{flight.flight_number}</span><span>·</span>
          <span>{formatDate(lang, snap.departure)}</span>
        </div>
        <div className="route">
          <div>
            <div className="iata" dir="ltr">{flight.origin}</div>
            <div className="time" dir="ltr">{flight.depart_time}</div>
          </div>
          <div className="leg">
            <div className="line"><Plane size={28} /></div>
            <Duration minutes={flight.duration_min} />
            <span>{stopsText}</span>
          </div>
          <div style={{ textAlign: "end" }}>
            <div className="iata" dir="ltr">{flight.destination}</div>
            <div className="time" dir="ltr">{flight.arrive_time}{flight.arrive_day_offset > 0 && <sup>+{flight.arrive_day_offset}</sup>}</div>
          </div>
        </div>
        <div className="chips" style={{ marginTop: 18 }}>
          <span className="chip">{t(`cabin_${cabin}`)}</span>
          <span className={`chip ${flight.refundable ? "good" : ""}`}>{flight.refundable ? <CircleCheck size={14} /> : null}{flight.refundable ? t("refundable") : t("non_refundable")}</span>
          {flight.baggage_kg ? <span className="chip"><Luggage size={14} /> {t("baggage", { kg: flight.baggage_kg })}</span> : null}
          {!flight.refundable && flight.change_fee ? <span className="chip">{t("change_fee", { amount: `${num(flight.change_fee, 0)} ${flight.currency}` })}</span> : null}
        </div>
      </div>
      <div className="pass-stub">
        <div className="fare"><small>{t("fare")}</small><span className="num" dir="ltr">{flight.fare !== null ? num(flight.fare, 0) : "—"} {flight.currency}</span></div>
      </div>
    </div>
  );
}

/* ───── Hotel ───── */
function HotelCard({ hotel, snap }: { hotel: Hotel; snap: Snapshot }) {
  const { t, lang, num } = useI18n();
  const checkIn = snap.departure;
  const checkOut = addDays(checkIn, snap.nights);
  const cancel = hotel.free_cancel_days >= 2 ? t("free_cancel", { n: hotel.free_cancel_days }) : hotel.free_cancel_days === 1 ? t("free_cancel_1") : t("no_cancel");
  return (
    <div className="card">
      <div className="card-title"><h3><Building2 size={15} /> {t("hotel")}</h3><span className="chip">{t("nights_n", { n: snap.nights })}</span></div>
      <div className="hotel">
        <div className="hotel-art" aria-hidden="true"><Building2 size={44} strokeWidth={1.5} /></div>
        <div>
          <h4>{hotel.name}</h4>
          {hotel.stars ? <div className="stars" aria-label={`${hotel.stars} / 5`}>{Array.from({ length: hotel.stars }, (_, i) => <Star key={i} size={16} fill="currentColor" />)}</div> : null}
          <div className="hotel-sub">
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><MapPin size={15} /> {hotel.area}, {hotel.city}</span>
            <span className="num" dir="ltr">{formatDate(lang, checkIn)} → {formatDate(lang, checkOut)}</span>
          </div>
          <div className="hotel-price"><b className="num" dir="ltr">{num(hotel.nightly_rate, 0)} {hotel.currency}</b><span>{t("per_night")}</span></div>
          <div className="chips">
            <span className={`chip ${hotel.free_cancel_days > 0 ? "good" : "bad"}`}>{hotel.free_cancel_days > 0 ? <CircleCheck size={14} /> : <CircleX size={14} />}{cancel}</span>
            <span className="chip"><Coffee size={14} /> {hotel.breakfast_included ? t("breakfast") : t("no_breakfast")}</span>
            {hotel.amenities.slice(0, 3).map((a) => <span className="chip" key={a}>{a}</span>)}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───── Airport transfers (simulated data) ───── */
const KIND_ICON: Record<string, LucideIcon> = { train: TrainFront, metro: TrainFront, bus: Bus, shuttle: Bus, taxi: CarTaxiFront, walk: Footprints };

function kindOf(tr: Transfer): string {
  if (tr.kind && KIND_ICON[tr.kind.toLowerCase()]) return tr.kind.toLowerCase();
  const m = (tr.mode ?? "").toLowerCase();
  if (/taxi|ride/.test(m)) return "taxi";
  if (/shuttle|coach/.test(m)) return "shuttle";
  if (/bus/.test(m)) return "bus";
  if (/walk/.test(m)) return "walk";
  return "train";
}

function Transfers({ transfers, currency }: { transfers: Transfer[]; currency: string }) {
  const { t, num } = useI18n();
  const ordered = [...transfers].sort((a, b) => Number(b.tags?.includes("recommended")) - Number(a.tags?.includes("recommended")));
  return (
    <div className="card">
      <div className="card-title">
        <h3><TrainFront size={15} /> {t("tr_title")}</h3>
        <span className="badge-mock"><FlaskConical size={13} /> {t("tr_badge")}</span>
      </div>
      <div className="transfers">
        {ordered.map((tr, i) => {
          const Icon = KIND_ICON[kindOf(tr)] ?? TrainFront;
          const rec = tr.tags?.includes("recommended");
          return (
            <motion.div key={i} className={`tcard${rec ? " rec" : ""}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.07 }}>
              <span className="t-icon"><Icon size={20} /></span>
              <h4>{tr.mode}</h4>
              {typeof tr.duration_min === "number" && <div className="t-time num" dir="ltr">{tr.duration_min}<small>{t("min")}</small></div>}
              <div className="t-row">
                {typeof tr.distance_km === "number" && <span><b className="num" dir="ltr">{num(tr.distance_km, 1)}</b> {t("km")}</span>}
                {typeof tr.cost === "number" && <b className="num" dir="ltr">{num(tr.cost)} {currency}</b>}
              </div>
              <div className="tags">
                {(tr.tags ?? []).filter((x) => ["recommended", "fastest", "cheapest"].includes(x)).map((x) => <span key={x} className={`tag ${x}`}>{t(`tag_${x}`)}</span>)}
              </div>
            </motion.div>
          );
        })}
      </div>
      <p className="foot">{t("tr_note")}</p>
    </div>
  );
}

/* ───── Agent narrative ───── */
function Narrative({ data }: { data: PlanResult }) {
  const { t, lang } = useI18n();
  return (
    <details className="card details">
      <summary>
        <span>{t("nar_title")}</span>
        <span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}>
          {data.language !== lang && <span className="chip">{t("nar_lang_note", { lang: t(`lang_${data.language}`) })}</span>}
          <ChevronDown className="chev-i" size={20} />
        </span>
      </summary>
      <div className="md" dir="auto"><ReactMarkdown remarkPlugins={[remarkGfm]}>{data.narrative}</ReactMarkdown></div>
    </details>
  );
}

export function Results({ data, snap }: { data: PlanResult; snap: Snapshot }) {
  const { flight, hotel, cabin } = data.plan;
  return (
    <div className="stack">
      <Reveal><Verdict data={data} snap={snap} /></Reveal>
      <Reveal delay={0.08}><Cost data={data} snap={snap} /></Reveal>
      {flight && <Reveal delay={0.16}><FlightPass flight={flight} cabin={cabin} snap={snap} /></Reveal>}
      {hotel && <Reveal delay={0.24}><HotelCard hotel={hotel} snap={snap} /></Reveal>}
      {data.transfers.length > 0 && <Reveal delay={0.32}><Transfers transfers={data.transfers} currency={data.currency || snap.currency} /></Reveal>}
      <Reveal delay={0.4}><Narrative data={data} /></Reveal>
    </div>
  );
}
