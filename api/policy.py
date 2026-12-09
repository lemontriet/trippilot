"""Deterministic company-travel-policy check for a planned trip.

The agent is told to follow the policy, but its own claim is not trusted. This module re-checks the
flight and hotel it chose against the traveler's limits, using the real flight and hotel records.

Rules (from the TripPilot corporate travel policy):
- Cabin: economy is always allowed. Business is allowed only when the traveler's cabin_policy is
  "business_over_6h" and the flight lasts more than 360 minutes.
- Hotel: the nightly rate, converted into the traveler's currency, must not exceed hotel_cap_per_night.

The traveler's limits come from the person using the app (typed in by hand), not from a stored list.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal

import boto3

REGION = "us-west-2"
# Indicative USD value of one unit of each currency. Same table as the tool Lambda and routing.py.
USD_PER = {"USD": 1.0, "AED": 0.2723, "SAR": 0.2667, "QAR": 0.2747, "GBP": 1.27, "EUR": 1.08,
           "SGD": 0.74, "INR": 0.012, "EGP": 0.0205, "TRY": 0.031}
CABIN_POLICIES = ("economy", "business_over_6h")
BUSINESS_MIN_MINUTES = 360  # a flight of exactly 360 minutes does not qualify


@dataclass
class Check:
    rule: str        # "cabin", "hotel_cap" or "missing"
    ok: bool
    values: dict     # numbers and names for the message, kept raw so the UI can localize them


@dataclass
class Verdict:
    status: str      # compliant | non_compliant | unverified
    checks: list[Check] = field(default_factory=list)

    def violations(self) -> list[str]:
        """English descriptions of failed checks, used to ask the agent to re-plan."""
        out: list[str] = []
        for c in self.checks:
            if c.ok:
                continue
            v = c.values
            if c.rule == "cabin":
                out.append(f"{v['cabin']} cabin is not allowed for this traveler on a {v['hours']} hour flight; "
                           "use economy")
            elif c.rule == "hotel_cap":
                out.append(f"hotel {v['hotel_id']} costs {v['rate']} {v['cur']} per night, above the "
                           f"{v['cap']} {v['cur']} cap; choose a hotel at or below the cap")
        return out


@dataclass
class Verification:
    verdict: Verdict
    flight: dict | None = None   # the records that were checked, for display
    hotel: dict | None = None


def _num(x: object) -> float:
    return float(x) if isinstance(x, (int, float, Decimal)) else 0.0


def evaluate(profile: dict, cabin: str, flight: dict | None, hotel: dict | None,
             flight_id: str = "", hotel_id: str = "") -> Verdict:
    """Check a chosen flight and hotel against a traveler profile. Pure function, no AWS calls."""
    checks: list[Check] = []
    cabin = (cabin or "economy").lower()
    name = profile.get("name", "")

    if flight_id and flight is None:
        checks.append(Check("missing", False, {"kind": "flight", "id": flight_id}))
    if flight is not None:
        minutes = _num(flight.get("duration_min"))
        allowed = cabin == "economy" or (profile.get("cabin_policy") == "business_over_6h"
                                         and minutes > BUSINESS_MIN_MINUTES)
        checks.append(Check("cabin", allowed, {"cabin": cabin, "hours": round(minutes / 60, 1), "name": name}))

    if hotel_id and hotel is None:
        checks.append(Check("missing", False, {"kind": "hotel", "id": hotel_id}))
    if hotel is not None:
        pref = profile.get("preferred_currency", "USD")
        cur = hotel.get("currency", pref)
        if cur in USD_PER and pref in USD_PER:
            rate = round(_num(hotel.get("nightly_rate")) * USD_PER[cur] / USD_PER[pref], 2)
            cap = _num(profile.get("hotel_cap_per_night"))
            checks.append(Check("hotel_cap", cap <= 0 or rate <= cap + 1e-9,
                                {"rate": rate, "cap": round(cap, 2), "cur": pref, "hotel_id": hotel_id}))
        else:
            checks.append(Check("missing", False, {"kind": "hotel", "id": hotel_id}))

    # Any failed rule makes the plan non-compliant. Both parts must be checked to call it compliant.
    if any(not c.ok and c.rule != "missing" for c in checks):
        status = "non_compliant"
    elif flight is not None and hotel is not None and all(c.ok for c in checks):
        status = "compliant"
    else:
        status = "unverified"
    return Verdict(status, checks)


_TABLES: dict[str, str] = {}


def _table(param: str):
    """Resolve a table name from SSM once, then return a DynamoDB Table."""
    if param not in _TABLES:
        ssm = boto3.client("ssm", region_name=REGION)
        _TABLES[param] = ssm.get_parameter(Name=param)["Parameter"]["Value"]
    return boto3.resource("dynamodb", region_name=REGION).Table(_TABLES[param])


def verify_plan(profile: dict, cabin: str, flight_id: str, hotel_id: str) -> Verification:
    """Look up the chosen flight and hotel, then evaluate them against the profile."""
    if not flight_id and not hotel_id:
        return Verification(Verdict("unverified"))
    flight = hotel = None
    if flight_id:
        flight = _table("/app/workshop/trippilot/flights-table").get_item(Key={"flight_id": flight_id}).get("Item")
    if hotel_id:
        hotel = _table("/app/workshop/trippilot/hotels-table").get_item(Key={"hotel_id": hotel_id}).get("Item")
    return Verification(evaluate(profile, cabin, flight, hotel, flight_id, hotel_id), flight, hotel)
