import type { FormState, Lang, PlanResult, Stage, StreamEvent } from "./types.ts";

/** Coded validation errors returned by the server (HTTP 422). */
export class ValidationFailed extends Error {
  errors: { code: string; field: string }[];
  constructor(errors: { code: string; field: string }[]) {
    super("validation failed");
    this.errors = errors;
  }
}

export interface Meta {
  currencies: string[];
  cabins: string[];
  cabinPolicies: string[];
}

export async function loadMeta(): Promise<Meta> {
  const res = await fetch("/api/meta");
  if (!res.ok) throw new Error(`meta ${res.status}`);
  return res.json();
}

/**
 * Ask the server to plan a trip. The server streams one JSON event per line:
 * stage events while it works, then a result (or an error).
 */
export async function planTrip(
  form: FormState,
  lang: Lang,
  onStage: (stage: Stage, violations?: string[]) => void,
  signal?: AbortSignal,
): Promise<PlanResult> {
  const res = await fetch("/api/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      traveler_name: form.travelerName.trim(),
      home_airport: form.homeAirport.trim(),
      origin: form.origin.trim(),
      destination: form.destination.trim(),
      hotel_location: form.hotelLocation.trim(),
      currency: form.currency,
      budget: Number(form.budget),
      hotel_cap: Number(form.hotelCap),
      cabin_policy: form.cabinPolicy,
      cabin: form.cabin,
      departure: form.departure,
      nights: Number(form.nights),
      language: lang,
    }),
  });
  if (res.status === 422) throw new ValidationFailed((await res.json()).errors ?? []);
  if (!res.ok || !res.body) throw new Error(`The server answered ${res.status}.`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: PlanResult | null = null;
  const handle = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as StreamEvent;
    if (event.type === "stage") onStage(event.stage, event.violations);
    else if (event.type === "result") result = event.data;
    else if (event.type === "error") throw new Error(event.message);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach(handle);
  }
  handle(buffer);
  if (!result) throw new Error("The server finished without a result.");
  return result;
}
