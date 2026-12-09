"""Airport-to-accommodation routing for TripPilot.

*** MOCK DATA: this module calls no external API and needs no API key. ***
Routes, durations, distances and fares below are realistic but simulated estimates.

To use a real source later (an MCP server or the Google Maps Routes API), write a class that
implements `RouteProvider` (return `RouteOption` objects with costs in USD) and set `PROVIDER`.
The `@tool` function and the rest of the agent do not change.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

from strands import tool

SOURCE_LABEL = "SIMULATED / MOCK route data. No external maps or routing API was called."

# Indicative USD value of one unit of each currency. Keep in sync with the tool Lambda's USD_PER.
USD_PER = {"USD": 1.0, "AED": 0.2723, "SAR": 0.2667, "QAR": 0.2747, "GBP": 1.27, "EUR": 1.08,
           "SGD": 0.74, "INR": 0.012, "EGP": 0.0205, "TRY": 0.031}

# Value of a traveler's time, used only to pick a "recommended" option (USD per minute).
TIME_VALUE_USD_PER_MIN = 0.5


@dataclass
class RouteOption:
    """One way to get from the airport to the hotel. Cost is in USD; the tool converts it."""
    mode: str              # e.g. "Express train", "Taxi / rideshare", "Airport shuttle"
    name: str              # the specific service or line
    duration_min: int
    distance_km: float
    cost_usd: float
    steps: list[str]
    tags: list[str] = field(default_factory=list)


class RouteProvider(Protocol):
    """Contract for any routing source (mock now, real service later)."""

    def get_routes(self, airport_code: str, hotel_name: str, hotel_area: str) -> tuple[dict, list[RouteOption]]:
        """Return (airport info, route options) for the airport and hotel."""
        ...


@dataclass(frozen=True)
class Transit:
    """A fast public-transport link from the airport to a city hub."""
    mode: str
    line: str
    hub: str
    minutes: int
    fare_usd: float
    km: float


@dataclass(frozen=True)
class Airport:
    name: str
    city: str
    city_km: float          # distance from the airport to the city centre
    speed_kmh: float        # average road speed into the city
    taxi_base_usd: float
    taxi_per_km_usd: float
    shuttle_usd: float
    transit: tuple[Transit, ...] = ()


# Curated mock data for the airports in the TripPilot inventory.
AIRPORTS: dict[str, Airport] = {
    "LHR": Airport("London Heathrow", "London", 23, 35, 8.0, 3.1, 14.0, (
        Transit("Express train", "Heathrow Express", "Paddington", 15, 32.0, 24),
        Transit("Metro / rail", "Elizabeth line", "Paddington / Liverpool Street", 32, 17.5, 24))),
    "DXB": Airport("Dubai International", "Dubai", 15, 50, 3.5, 0.75, 8.0, (
        Transit("Metro", "Dubai Metro Red Line", "Burj Khalifa / Dubai Mall", 24, 2.2, 17),)),
    "DOH": Airport("Hamad International", "Doha", 16, 55, 3.0, 0.85, 7.0, (
        Transit("Metro", "Doha Metro Red Line", "Msheireb", 22, 2.8, 17),)),
    "AUH": Airport("Zayed International", "Abu Dhabi", 30, 70, 3.5, 0.8, 12.0, (
        Transit("Express bus", "Airport Express Bus A1", "Abu Dhabi city centre", 45, 1.1, 30),)),
    "IST": Airport("Istanbul Airport", "Istanbul", 40, 60, 2.0, 0.9, 7.0, (
        Transit("Metro", "M11 Metro", "Gayrettepe", 34, 1.8, 38),)),
    "FRA": Airport("Frankfurt Airport", "Frankfurt", 12, 45, 5.0, 2.3, 7.0, (
        Transit("Regional train", "S-Bahn S8 / S9", "Frankfurt Hauptbahnhof", 12, 5.6, 11),)),
    "CDG": Airport("Paris Charles de Gaulle", "Paris", 25, 40, 6.0, 2.2, 18.0, (
        Transit("Metro / RER", "RER B", "Chatelet - Les Halles", 35, 14.0, 28),)),
    "AMS": Airport("Amsterdam Schiphol", "Amsterdam", 15, 45, 7.0, 2.6, 6.0, (
        Transit("Train", "NS Intercity / Sprinter", "Amsterdam Centraal", 17, 6.4, 15),)),
    "MAD": Airport("Madrid-Barajas", "Madrid", 13, 40, 5.0, 2.3, 6.0, (
        Transit("Metro", "Metro Line 8", "Nuevos Ministerios", 13, 5.4, 10),)),
    "JFK": Airport("New York JFK", "New York", 24, 35, 10.0, 2.5, 22.0, (
        Transit("Train + AirTrain", "AirTrain and LIRR", "Penn Station", 40, 16.0, 26),)),
    "SIN": Airport("Singapore Changi", "Singapore", 20, 55, 6.0, 1.0, 7.0, (
        Transit("Metro", "MRT East-West Line", "City Hall", 32, 1.9, 22),)),
    "RUH": Airport("King Khalid International", "Riyadh", 35, 70, 4.0, 0.8, 10.0),
    "JED": Airport("King Abdulaziz International", "Jeddah", 33, 65, 4.0, 0.8, 10.0),
}

# Hotel inventory uses city codes; map them to the main airport.
CITY_TO_AIRPORT = {"LON": "LHR", "PAR": "CDG", "NYC": "JFK"}

# Taxi distance relative to the city centre, by hotel area.
AREA_FACTOR = {"city centre": 1.0, "business district": 1.12, "old town": 0.97, "waterfront": 1.2, "airport": 0.08}
# Last leg from the transit hub to the hotel: (minutes, km, USD).
LAST_MILE = {"city centre": (8, 1.0, 0.0), "business district": (14, 3.0, 3.0),
             "old town": (14, 2.5, 3.0), "waterfront": (18, 4.0, 5.0)}


def normalize_area(area: str) -> str:
    """Map free text like 'Downtown' or 'Old Town' onto the hotel areas in the inventory."""
    text = area.lower()
    for key, words in (("airport", ("airport",)), ("business district", ("business",)),
                       ("old town", ("old",)), ("waterfront", ("water", "harbour", "harbor", "marina", "bay"))):
        if any(w in text for w in words):
            return key
    return "city centre"  # default, also covers 'centre', 'center' and 'downtown'


def _fallback_airport(code: str) -> Airport:
    """Build a plausible airport for a code we have no data for. Deterministic, so results are stable."""
    city_km = 14 + sum(ord(c) for c in code) % 21  # 14 to 34 km
    transit = Transit("Public transit (estimated)", "Bus / metro to the city", "city centre",
                      round(city_km / 30 * 60 + 15), round(2.5 + city_km * 0.12, 2), city_km)
    return Airport(f"{code} airport (estimated)", "the destination city", city_km, 40, 5.0, 1.6, 12.0, (transit,))


class MockRouteProvider:
    """Builds routes from the curated data above, or from a generic estimate for unknown airports."""

    def get_routes(self, airport_code: str, hotel_name: str, hotel_area: str) -> tuple[dict, list[RouteOption]]:
        code = CITY_TO_AIRPORT.get(airport_code.upper(), airport_code.upper())
        curated = code in AIRPORTS
        airport = AIRPORTS.get(code) or _fallback_airport(code)
        area = normalize_area(hotel_area)
        info = {"code": code, "name": airport.name, "city": airport.city, "curated_data": curated}

        taxi_km = round(max(1.5, airport.city_km * AREA_FACTOR[area]), 1)
        taxi_min = round(taxi_km / airport.speed_kmh * 60 + 8)  # +8 min for the queue and pickup
        taxi_cost = round(airport.taxi_base_usd + airport.taxi_per_km_usd * taxi_km, 2)

        if area == "airport":  # hotel at the airport: no real journey
            options = [
                RouteOption("Walk / hotel shuttle", "Hotel courtesy shuttle", 8, 1.0, 0.0,
                            ["Follow signs from arrivals to the hotel shuttle stop or walkway.",
                             f"Take the free shuttle or walk to {hotel_name} (~8 min)."]),
                RouteOption("Taxi / rideshare", "Short taxi hop", 6, 1.5, round(airport.taxi_base_usd + 1.5, 2),
                            ["Take a taxi from the arrivals rank.", f"Ride about 1.5 km to {hotel_name}."]),
            ]
        else:
            options = [RouteOption(
                "Taxi / rideshare", "Taxi or rideshare", taxi_min, taxi_km, taxi_cost,
                ["Join the taxi or rideshare queue outside arrivals.",
                 f"Ride about {taxi_km} km to {hotel_name} in the {area} area.",
                 "Allow extra time at peak traffic."])]
            lm_min, lm_km, lm_usd = LAST_MILE[area]
            for t in airport.transit:
                options.append(RouteOption(
                    t.mode, t.line, t.minutes + lm_min, round(t.km + lm_km, 1), round(t.fare_usd + lm_usd, 2),
                    [f"From {airport.name}, follow signs to {t.line}.",
                     f"Ride {t.line} to {t.hub} (~{t.minutes} min).",
                     f"From {t.hub}, walk or take a short taxi to {hotel_name} in the {area} area (~{lm_min} min)."]))
            options.append(RouteOption(
                "Airport shuttle", "Airport shuttle / coach", round(taxi_min * 1.35 + 12), taxi_km, airport.shuttle_usd,
                ["Board the airport shuttle or coach from the arrivals forecourt (wait ~10 to 15 min).",
                 f"Ride to the stop nearest {hotel_name}.",
                 "Walk or take a short taxi for the last stretch."]))
        return info, options


PROVIDER: RouteProvider = MockRouteProvider()  # swap this line to use a real routing service


def _tag(options: list[RouteOption]) -> dict:
    """Rank options and tag the fastest, cheapest and recommended ones."""
    score = lambda o: o.duration_min + o.cost_usd / TIME_VALUE_USD_PER_MIN
    fastest = min(options, key=lambda o: o.duration_min)
    cheapest = min(options, key=lambda o: o.cost_usd)
    best = min(options, key=score)
    fastest.tags.append("fastest")
    cheapest.tags.append("cheapest")
    best.tags.append("recommended")
    return {"fastest": fastest.name, "cheapest": cheapest.name, "recommended": best.name,
            "ordered": sorted(options, key=score)}


def build_routes(airport_code: str, hotel_name: str, hotel_area: str, currency: str,
                 provider: RouteProvider = PROVIDER) -> dict:
    """Get routes from the provider and convert costs into the traveler's currency."""
    cur = currency.upper()
    if cur not in USD_PER:
        raise ValueError(f"Unsupported currency {currency}; use one of {', '.join(sorted(USD_PER))}.")
    info, options = provider.get_routes(airport_code, hotel_name, hotel_area)
    ranked = _tag(options)
    return {
        "simulated": True,
        "source": SOURCE_LABEL,
        "airport": info,
        "accommodation": {"name": hotel_name, "area": hotel_area},
        "currency": cur,
        "fastest": ranked["fastest"], "cheapest": ranked["cheapest"], "recommended": ranked["recommended"],
        "note": "Durations and costs are indicative estimates. Costs use fixed workshop exchange rates.",
        "routes": [{"mode": o.mode, "name": o.name, "duration_min": o.duration_min,
                    "distance_km": o.distance_km, "cost": round(o.cost_usd / USD_PER[cur], 2), "currency": cur,
                    "tags": o.tags, "steps": o.steps} for o in ranked["ordered"]],
    }


@tool
def get_airport_to_hotel_routes(airport_code: str, hotel_name: str, hotel_area: str, currency: str = "USD") -> dict:
    """Get the best and fastest ways to travel from the arrival airport to the chosen hotel.

    Call this once you have decided the arrival airport and the recommended hotel. The data is
    SIMULATED (mock), not live: always tell the traveler the routes are simulated estimates.
    Returns up to four options (express train or metro, taxi or rideshare, airport shuttle), each
    with duration in minutes, distance in km, an approximate cost in the requested currency, tags
    (fastest, cheapest, recommended) and short step-by-step directions.

    Args:
        airport_code: IATA code of the arrival airport, for example LHR or DXB.
        hotel_name: Name of the recommended hotel.
        hotel_area: Hotel area, for example City centre, Business district, Old town, Waterfront or Airport.
        currency: Currency for the costs, for example USD, EUR, GBP, AED, SAR, QAR, SGD, INR, EGP or TRY.
    """
    try:
        return {"status": "success", "content": [{"json": build_routes(airport_code, hotel_name, hotel_area, currency)}]}
    except ValueError as exc:
        return {"status": "error", "content": [{"text": str(exc)}]}
