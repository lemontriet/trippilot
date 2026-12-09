"""Planning logic behind the TripPilot API: validate input, build the prompt, call the deployed agent,
parse its reply, and enforce the company travel policy on the plan it returns."""
from __future__ import annotations

import json
import os
import re
import uuid
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Callable, Iterator

import boto3
from botocore.config import Config

from policy import CABIN_POLICIES, Verification, verify_plan

REGION = "us-west-2"
STACK_NAME = "AgentCore-AgentCoreProject-default"
# Currencies the agent's convert_currency tool supports.
CURRENCIES = ["USD", "EUR", "GBP", "AED", "SAR", "QAR", "SGD", "INR", "EGP", "TRY"]
CABINS = ["economy", "business"]


@dataclass
class TripRequest:
    traveler_name: str
    home_airport: str          # city or airport code; also the origin when no origin is given
    origin: str                # optional; empty means "use the home airport"
    destination: str
    hotel_location: str
    currency: str              # currency of the budget, the hotel cap and every price shown
    budget: float
    hotel_cap: float           # company policy: maximum hotel rate per night, in `currency`
    cabin_policy: str          # "economy" or "business_over_6h"
    cabin: str                 # cabin requested for this trip
    departure: date
    nights: int
    language: str = "en"       # language of the agent's answer

    @property
    def effective_origin(self) -> str:
        return self.origin.strip() or self.home_airport.strip()

    @property
    def actor_id(self) -> str:
        """Stable memory key derived from the traveler's name."""
        slug = re.sub(r"[^a-z0-9]+", "-", self.traveler_name.strip().lower()).strip("-")
        return slug[:40] or "traveler"

    def profile(self) -> dict:
        """The traveler profile the compliance check uses, built from what the user typed."""
        return {"name": self.traveler_name.strip(), "home_airport": self.home_airport.strip(),
                "preferred_currency": self.currency, "cabin_policy": self.cabin_policy,
                "hotel_cap_per_night": self.hotel_cap}


def validate(req: TripRequest) -> list[tuple[str, str]]:
    """Return (error key, field key) pairs for the UI to translate. An empty list means the request is valid."""
    errors: list[tuple[str, str]] = []
    for field_key, value in (("traveler_name", req.traveler_name), ("home_airport", req.home_airport),
                             ("destination", req.destination), ("hotel_location", req.hotel_location)):
        if not value.strip():
            errors.append(("err_required", field_key))
        elif len(value.strip()) > 80:
            errors.append(("err_too_long", field_key))
    if len(req.origin.strip()) > 80:
        errors.append(("err_too_long", "origin"))
    if req.effective_origin and req.effective_origin.lower() == req.destination.strip().lower():
        errors.append(("err_same", ""))
    if req.currency not in CURRENCIES:
        errors.append(("err_currency", ""))
    if not req.budget > 0:
        errors.append(("err_budget", ""))
    if not req.hotel_cap > 0:
        errors.append(("err_cap", ""))
    if req.cabin_policy not in CABIN_POLICIES:
        errors.append(("err_policy", ""))
    if req.cabin not in CABINS:
        errors.append(("err_cabin", ""))
    if req.departure < date.today():
        errors.append(("err_past", ""))
    if not 1 <= req.nights <= 30:
        errors.append(("err_nights", ""))
    return errors


# The UI asks for a JSON block so it can show structured results without parsing prose.
OUTPUT_CONTRACT = """\
After your answer, end the reply with ONE fenced ```json block and nothing after it, in exactly this shape:
{"currency": "<ISO code>", "breakdown": [{"label": "<short label>", "amount": <number>}],
 "total_estimated_cost": <number>, "summary": "<one sentence>",
 "plan": {"flight_id": "<flight_id from search_flights>", "cabin": "economy or business",
          "hotel_id": "<hotel_id from search_hotels>"},
 "transfers": [{"kind": "train | metro | bus | taxi | shuttle | walk", "mode": "<service name>",
                "duration_min": <number>, "distance_km": <number>, "cost": <number>,
                "tags": ["fastest" | "cheapest" | "recommended"]}]}
Rules for the block: every amount is in the requested currency and every breakdown item is part of the
total; the total is the sum of the breakdown amounts. Include the recommended airport-to-hotel transfer
as a breakdown item. "plan" must hold the exact ids of the flight and hotel you recommend, copied from the
tool results. "transfers" lists the options from get_airport_to_hotel_routes with costs in the requested
currency (leave it empty if that tool was not used). Keep "kind" and "tags" in English exactly as shown."""

ARABIC_RULE = (
    "Write the answer in Arabic (Modern Standard Arabic). In the JSON block, write labels, summary and "
    "transfer modes in Arabic, but keep the JSON keys, ids, currency codes, kind and tags in English and all "
    "numbers in Western digits (0-9).")

CABIN_RULE_TEXT = {
    "economy": "economy only; business is never allowed",
    "business_over_6h": "economy by default; business is allowed only on a flight longer than 6 hours "
                        "(more than 360 minutes)",
}


def build_prompt(req: TripRequest, corrections: list[str] | None = None) -> str:
    """Turn the form values into a single planning prompt for the agent."""
    profile = (
        f"Traveler: {req.traveler_name.strip()}. Home airport: {req.home_airport.strip()}. "
        f"Company travel policy for this traveler: cabin rule = {CABIN_RULE_TEXT[req.cabin_policy]}; "
        f"hotel cap = {req.hotel_cap:,.2f} {req.currency} per night. This profile was typed in by the user and "
        "is not stored anywhere, so do not call get_traveler_profile: use these limits. "
        "Follow them strictly and only recommend a flight and hotel that comply. If the requested cabin is not "
        "allowed, plan economy and say why. If nothing complies, say so and recommend the closest compliant "
        "option. ")
    fix = ""
    if corrections:
        fix = ("\nCORRECTION: your previous plan broke the travel policy: " + "; ".join(corrections) +
               ". Plan again and fix every one of these.")
    lang = f"\n{ARABIC_RULE}" if req.language == "ar" else ""
    return (
        f"Plan a trip. Origin: {req.effective_origin}. Destination: {req.destination.strip()}. "
        f"Departure date: {req.departure.isoformat()} (one-way flight). Hotel stay: {req.nights} nights. "
        f"Preferred hotel location: {req.hotel_location.strip()}. Requested cabin: {req.cabin}. "
        f"Preferred currency: {req.currency}. Total budget: {req.budget:,.2f} {req.currency}.\n"
        "Find the best-value flight and a hotel matching the preferred location, using the airport and city "
        "codes you can derive from the names. Show every price in the preferred currency. "
        + profile +
        "Do not hold, confirm or cancel anything. Say clearly whether the total fits the budget."
        + fix + lang + "\n" + OUTPUT_CONTRACT
    )


_ARN: list[str] = []


def runtime_arn() -> str:
    """Find the deployed runtime ARN from the CloudFormation stack outputs (override with TRIPPILOT_RUNTIME_ARN)."""
    if os.environ.get("TRIPPILOT_RUNTIME_ARN"):
        return os.environ["TRIPPILOT_RUNTIME_ARN"]
    if not _ARN:
        cfn = boto3.client("cloudformation", region_name=REGION)
        for out in cfn.describe_stacks(StackName=STACK_NAME)["Stacks"][0]["Outputs"]:
            if "RuntimeArn" in out["OutputKey"] and "TripPilot" in out["OutputKey"]:
                _ARN.append(out["OutputValue"])
                break
        else:
            raise RuntimeError(f"No runtime ARN output found on stack {STACK_NAME}.")
    return _ARN[0]


def invoke_agent(prompt: str, arn: str, actor_id: str = "ui-user") -> str:
    """Call the deployed agent once, in a fresh session, and return its text reply."""
    client = boto3.client("bedrock-agentcore", region_name=REGION,
                          config=Config(read_timeout=300, retries={"max_attempts": 3, "mode": "standard"}))
    resp = client.invoke_agent_runtime(
        agentRuntimeArn=arn,
        runtimeSessionId=str(uuid.uuid4()),  # a new session per request keeps trips from mixing
        payload=json.dumps({"prompt": prompt, "actor_id": actor_id}).encode("utf-8"),
        contentType="application/json",
        accept="application/json",
    )
    body = resp["response"].read().decode("utf-8")
    try:
        data = json.loads(body)
    except json.JSONDecodeError:
        return body
    return data if isinstance(data, str) else json.dumps(data)


@dataclass
class TripResult:
    narrative: str                 # the agent's answer without the JSON block
    currency: str | None
    breakdown: list[dict]
    total: float | None
    summary: str | None
    transfers: list[dict]          # airport-to-hotel options; empty when absent
    plan: dict = field(default_factory=dict)   # ids of the chosen flight and hotel


_JSON_BLOCK = re.compile(r"```json\s*(\{.*?\})\s*```", re.DOTALL)


def parse_reply(text: str) -> TripResult:
    """Split the reply into prose and the structured block; fall back to prose only if the block is bad."""
    matches = list(_JSON_BLOCK.finditer(text))
    if not matches:
        return TripResult(text.strip(), None, [], None, None, [])
    last = matches[-1]
    narrative = (text[:last.start()] + text[last.end():]).strip()
    try:
        data = json.loads(last.group(1))
        breakdown = [b for b in data.get("breakdown", [])
                     if isinstance(b, dict) and isinstance(b.get("amount"), (int, float))]
        # Prefer our own sum of the breakdown over the model's stated total.
        total = round(sum(b["amount"] for b in breakdown), 2) if breakdown else data.get("total_estimated_cost")
        transfers = [t for t in data.get("transfers", []) if isinstance(t, dict)]
        plan = data.get("plan") if isinstance(data.get("plan"), dict) else {}
        return TripResult(narrative, data.get("currency"), breakdown,
                          float(total) if isinstance(total, (int, float)) else None,
                          data.get("summary"), transfers, plan)
    except (json.JSONDecodeError, AttributeError, TypeError):
        return TripResult(text.strip(), None, [], None, None, [])


def _plain(v):
    """DynamoDB returns Decimal; turn it into plain JSON numbers."""
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    if isinstance(v, list):
        return [_plain(x) for x in v]
    return v


def _flight_view(f: dict | None, cabin: str) -> dict | None:
    """The flight facts the UI shows, taken from the database record rather than the agent's text."""
    if not f:
        return None
    c = (f.get("cabins") or {}).get(cabin) or (f.get("cabins") or {}).get("economy") or {}
    return _plain({
        "flight_id": f.get("flight_id"), "airline": f.get("airline"), "flight_number": f.get("flight_number"),
        "origin": f.get("origin"), "destination": f.get("destination"),
        "depart_time": f.get("depart_time"), "arrive_time": f.get("arrive_time"),
        "arrive_day_offset": f.get("arrive_day_offset", 0), "duration_min": f.get("duration_min"),
        "stops": f.get("stops", 0), "fare": c.get("fare"), "currency": f.get("currency"),
        "refundable": bool(c.get("refundable", False)), "change_fee": c.get("change_fee"),
        "baggage_kg": (f.get("baggage_kg") or {}).get(cabin),
    })


def _hotel_view(h: dict | None) -> dict | None:
    if not h:
        return None
    return _plain({
        "hotel_id": h.get("hotel_id"), "name": h.get("name"), "city": h.get("city"), "area": h.get("area"),
        "stars": h.get("stars"), "nightly_rate": h.get("nightly_rate"), "currency": h.get("currency"),
        "free_cancel_days": h.get("free_cancel_days", 0), "breakfast_included": bool(h.get("breakfast_included")),
        "amenities": h.get("amenities", []),
    })


def result_payload(req: TripRequest, result: TripResult, ver: Verification, replanned: bool) -> dict:
    """Everything the UI needs to draw the result."""
    cabin = str(result.plan.get("cabin") or req.cabin)
    return {
        "narrative": result.narrative, "summary": result.summary,
        "currency": result.currency or req.currency, "total": result.total, "breakdown": result.breakdown,
        "transfers": result.transfers, "language": req.language, "replanned": replanned,
        "plan": {"cabin": cabin, "flight": _flight_view(ver.flight, cabin), "hotel": _hotel_view(ver.hotel)},
        "verdict": {"status": ver.verdict.status,
                    "checks": [{"rule": c.rule, "ok": c.ok, "values": c.values} for c in ver.verdict.checks]},
    }


def _check(result: TripResult, req: TripRequest) -> Verification:
    plan = result.plan
    return verify_plan(req.profile(), str(plan.get("cabin") or req.cabin),
                       str(plan.get("flight_id") or ""), str(plan.get("hotel_id") or ""))


def iter_plan(req: TripRequest, arn: str,
              invoke: Callable[[str, str, str], str] = invoke_agent) -> Iterator[dict]:
    """Plan a trip and yield progress events, ending with a result event.

    Asks the agent for a plan, verifies it against the travel policy, and re-plans once if it breaks it."""
    yield {"type": "stage", "stage": "planning"}
    result = parse_reply(invoke(build_prompt(req), arn, req.actor_id))
    yield {"type": "stage", "stage": "verifying"}
    ver = _check(result, req)
    replanned = False
    if ver.verdict.status == "non_compliant":
        # One corrective pass: tell the agent exactly what broke the policy.
        replanned = True
        violations = ver.verdict.violations()
        yield {"type": "stage", "stage": "replanning", "violations": violations}
        result = parse_reply(invoke(build_prompt(req, violations), arn, req.actor_id))
        yield {"type": "stage", "stage": "verifying"}
        ver = _check(result, req)
    yield {"type": "result", "data": result_payload(req, result, ver, replanned)}
