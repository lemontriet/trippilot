export type Lang = "en" | "ar";
export type CabinPolicy = "economy" | "business_over_6h";
export type Cabin = "economy" | "business";

/** Form values as typed. Numbers stay strings until they are validated and sent. */
export interface FormState {
  travelerName: string;
  homeAirport: string;
  origin: string;
  destination: string;
  hotelLocation: string;
  currency: string;
  budget: string;
  hotelCap: string;
  cabinPolicy: CabinPolicy;
  cabin: Cabin;
  departure: string; // yyyy-mm-dd
  nights: string;
}

export interface Check {
  rule: "cabin" | "hotel_cap" | "missing";
  ok: boolean;
  values: Record<string, string | number>;
}

export interface Verdict {
  status: "compliant" | "non_compliant" | "unverified";
  checks: Check[];
}

export interface Flight {
  flight_id: string;
  airline: string;
  flight_number: string;
  origin: string;
  destination: string;
  depart_time: string;
  arrive_time: string;
  arrive_day_offset: number;
  duration_min: number;
  stops: number;
  fare: number | null;
  currency: string;
  refundable: boolean;
  change_fee: number | null;
  baggage_kg: number | null;
}

export interface Hotel {
  hotel_id: string;
  name: string;
  city: string;
  area: string;
  stars: number | null;
  nightly_rate: number;
  currency: string;
  free_cancel_days: number;
  breakfast_included: boolean;
  amenities: string[];
}

export interface Transfer {
  kind?: string;
  mode?: string;
  duration_min?: number;
  distance_km?: number;
  cost?: number;
  tags?: string[];
}

export interface BreakdownItem {
  label?: string;
  amount: number;
}

export interface PlanResult {
  narrative: string;
  summary: string | null;
  currency: string;
  total: number | null;
  breakdown: BreakdownItem[];
  transfers: Transfer[];
  language: Lang;
  replanned: boolean;
  plan: { cabin: string; flight: Flight | null; hotel: Hotel | null };
  verdict: Verdict;
}

export type Stage = "planning" | "verifying" | "replanning";

export type StreamEvent =
  | { type: "stage"; stage: Stage; violations?: string[] }
  | { type: "result"; data: PlanResult }
  | { type: "error"; message: string };

export type FieldErrors = Partial<Record<keyof FormState | "form", string>>;
