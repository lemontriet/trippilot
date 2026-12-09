import type { FieldErrors, FormState } from "./types.ts";
import type { Translate } from "./i18n.ts";
import { todayIso } from "./format.ts";

/** Label key shown in "required" style errors, per field. */
const LABEL: Partial<Record<keyof FormState, string>> = {
  travelerName: "traveler_name",
  homeAirport: "home_airport",
  destination: "destination",
  hotelLocation: "hotel_location",
  origin: "origin",
};

/** The same rules as api/agent_client.py `validate`, so the page and the server agree. */
export function validateForm(f: FormState, currencies: string[], t: Translate): FieldErrors {
  const errors: FieldErrors = {};
  const required = ["travelerName", "homeAirport", "destination", "hotelLocation"] as const;
  for (const key of required) {
    const v = f[key].trim();
    const field = t(LABEL[key]!);
    if (!v) errors[key] = t("err_required", { field });
    else if (v.length > 80) errors[key] = t("err_too_long", { field });
  }
  if (f.origin.trim().length > 80) errors.origin = t("err_too_long", { field: t("origin") });

  const origin = f.origin.trim() || f.homeAirport.trim();
  if (origin && origin.toLowerCase() === f.destination.trim().toLowerCase()) {
    errors.destination = errors.destination ?? t("err_same");
  }
  if (!currencies.includes(f.currency)) errors.currency = t("err_currency");

  const budget = Number(f.budget);
  if (f.budget.trim() === "" || Number.isNaN(budget)) errors.budget = t("err_number");
  else if (!(budget > 0)) errors.budget = t("err_budget");

  const cap = Number(f.hotelCap);
  if (f.hotelCap.trim() === "" || Number.isNaN(cap)) errors.hotelCap = t("err_number");
  else if (!(cap > 0)) errors.hotelCap = t("err_cap");

  const nights = Number(f.nights);
  if (!Number.isInteger(nights) || nights < 1 || nights > 30) errors.nights = t("err_nights");

  if (!f.departure || f.departure < todayIso()) errors.departure = t("err_past");
  return errors;
}
