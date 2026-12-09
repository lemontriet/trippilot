import { BedDouble, CalendarDays, Hotel, Loader, MapPin, MapPinned, Plane, PlaneTakeoff, RotateCcw, User, Wallet } from "lucide-react";
import { useI18n } from "../ctx.tsx";
import { todayIso } from "../format.ts";
import type { Cabin, CabinPolicy, FieldErrors, FormState } from "../types.ts";
import { Field, Seg, Select, TextInput } from "./fields.tsx";

interface Props {
  form: FormState;
  errors: FieldErrors;
  busy: boolean;
  currencies: string[];
  onChange: (patch: Partial<FormState>) => void;
  onSubmit: () => void;
  onReset: () => void;
}

function Section({ icon, title, sub, children }: { icon: React.ReactNode; title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="sec">
      <div className="sec-head">
        <span className="sec-badge" aria-hidden="true">{icon}</span>
        <div>
          <h2>{title}</h2>
          <p>{sub}</p>
        </div>
      </div>
      <div className="fields">{children}</div>
    </div>
  );
}

export function TripForm({ form, errors, busy, currencies, onChange, onSubmit, onReset }: Props) {
  const { t } = useI18n();
  const hasErrors = Object.values(errors).some(Boolean);
  const policyHint = form.cabinPolicy === "economy" ? t("cabin_policy_hint_economy") : t("cabin_policy_hint_6h");

  return (
    <form className="card form-card" noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <Section icon={<User size={19} />} title={t("sec_traveler")} sub={t("sec_traveler_sub")}>
        <Field id="travelerName" label={t("traveler_name")} error={errors.travelerName}>
          <TextInput id="travelerName" icon={<User size={17} />} value={form.travelerName} invalid={!!errors.travelerName}
            placeholder={t("traveler_name_ph")} autoComplete="off" onChange={(e) => onChange({ travelerName: e.target.value })} />
        </Field>
        <Field id="homeAirport" label={t("home_airport")} hint={t("home_airport_hint")} error={errors.homeAirport}>
          <TextInput id="homeAirport" icon={<PlaneTakeoff size={17} />} value={form.homeAirport} invalid={!!errors.homeAirport}
            placeholder={t("home_airport_ph")} autoComplete="off" onChange={(e) => onChange({ homeAirport: e.target.value })} />
        </Field>
        <Field id="cabinPolicy" label={t("cabin_policy")} hint={policyHint}>
          <Seg<CabinPolicy> label={t("cabin_policy")} value={form.cabinPolicy} onChange={(v) => onChange({ cabinPolicy: v })}
            options={[{ value: "economy", label: t("policy_economy") }, { value: "business_over_6h", label: t("policy_6h") }]} />
        </Field>
        <Field id="hotelCap" label={t("hotel_cap")} hint={t("hotel_cap_hint")} error={errors.hotelCap}>
          <TextInput id="hotelCap" type="number" inputMode="decimal" min="0" step="any" icon={<Hotel size={17} />} suffix={form.currency}
            value={form.hotelCap} invalid={!!errors.hotelCap} placeholder="220" onChange={(e) => onChange({ hotelCap: e.target.value })} />
        </Field>
      </Section>

      <Section icon={<MapPinned size={19} />} title={t("sec_trip")} sub={t("sec_trip_sub")}>
        <div className="two">
          <Field id="origin" label={t("origin")} error={errors.origin}>
            <TextInput id="origin" icon={<PlaneTakeoff size={17} />} value={form.origin} invalid={!!errors.origin}
              placeholder={t("origin_ph")} autoComplete="off" onChange={(e) => onChange({ origin: e.target.value })} />
          </Field>
          <Field id="destination" label={t("destination")} error={errors.destination}>
            <TextInput id="destination" icon={<Plane size={17} />} value={form.destination} invalid={!!errors.destination}
              placeholder={t("destination_ph")} autoComplete="off" onChange={(e) => onChange({ destination: e.target.value })} />
          </Field>
        </div>
        <Field id="hotelLocation" label={t("hotel_location")} error={errors.hotelLocation}>
          <TextInput id="hotelLocation" icon={<MapPin size={17} />} value={form.hotelLocation} invalid={!!errors.hotelLocation}
            placeholder={t("hotel_location_ph")} autoComplete="off" onChange={(e) => onChange({ hotelLocation: e.target.value })} />
        </Field>
        <div className="two">
          <Field id="departure" label={t("departure")} error={errors.departure}>
            <TextInput id="departure" type="date" min={todayIso()} icon={<CalendarDays size={17} />} value={form.departure}
              invalid={!!errors.departure} onChange={(e) => onChange({ departure: e.target.value })} />
          </Field>
          <Field id="nights" label={t("nights")} error={errors.nights}>
            <TextInput id="nights" type="number" inputMode="numeric" min="1" max="30" step="1" icon={<BedDouble size={17} />}
              value={form.nights} invalid={!!errors.nights} onChange={(e) => onChange({ nights: e.target.value })} />
          </Field>
        </div>
        <Field id="cabin" label={t("cabin_label")} error={errors.cabin}>
          <Seg<Cabin> label={t("cabin_label")} value={form.cabin} onChange={(v) => onChange({ cabin: v })}
            options={[{ value: "economy", label: t("cabin_economy") }, { value: "business", label: t("cabin_business") }]} />
        </Field>
      </Section>

      <Section icon={<Wallet size={19} />} title={t("sec_budget")} sub={t("sec_budget_sub")}>
        <div className="two">
          <Field id="currency" label={t("currency")} error={errors.currency}>
            <Select id="currency" value={form.currency} onChange={(v) => onChange({ currency: v })}>
              {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field id="budget" label={t("budget")} error={errors.budget}>
            <TextInput id="budget" type="number" inputMode="decimal" min="0" step="any" icon={<Wallet size={17} />} suffix={form.currency}
              value={form.budget} invalid={!!errors.budget} placeholder="2500" onChange={(e) => onChange({ budget: e.target.value })} />
          </Field>
        </div>
      </Section>

      {hasErrors && <p className="form-error" role="alert">{t("err_form")}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy}>
        {busy ? <Loader size={20} className="spin-i" /> : <Plane size={20} className="flip" />}
        {busy ? t("submit_busy") : t("submit")}
      </button>
      <p style={{ textAlign: "center", marginTop: 14 }}>
        <button type="button" className="btn btn-ghost" onClick={onReset} disabled={busy}><RotateCcw size={15} /> {t("reset")}</button>
      </p>
    </form>
  );
}
