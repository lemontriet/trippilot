"""TripPilot API: a small local web server between the React app and the deployed agent.

The browser cannot sign AWS requests, so this server uses your local AWS credentials. It binds to
localhost only and has no sign-in, so do not expose it to a network as it is.
"""
from __future__ import annotations

import json
import logging
from datetime import date
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from agent_client import CABINS, CURRENCIES, TripRequest, iter_plan, runtime_arn, validate
from policy import CABIN_POLICIES

log = logging.getLogger("trippilot")
app = FastAPI(title="TripPilot API")


class PlanBody(BaseModel):
    """Request body. Loose limits here; `validate` applies the business rules and returns coded errors."""
    traveler_name: str = Field(max_length=200)
    home_airport: str = Field(max_length=200)
    origin: str = Field(default="", max_length=200)
    destination: str = Field(max_length=200)
    hotel_location: str = Field(max_length=200)
    currency: str
    budget: float
    hotel_cap: float
    cabin_policy: str
    cabin: str = "economy"
    departure: date
    nights: int
    language: str = "en"


@app.get("/api/meta")
def meta() -> dict:
    """Option lists, so the React app and the server never disagree."""
    return {"currencies": CURRENCIES, "cabins": CABINS, "cabinPolicies": list(CABIN_POLICIES)}


@app.post("/api/plan")
def plan(body: PlanBody):
    """Plan a trip. Streams newline-delimited JSON events: stage, then result (or error)."""
    req = TripRequest(**{**body.model_dump(), "language": "ar" if body.language == "ar" else "en"})
    errors = validate(req)
    if errors:
        return JSONResponse({"errors": [{"code": c, "field": f} for c, f in errors]}, status_code=422)

    def events():
        try:
            for event in iter_plan(req, runtime_arn()):
                yield json.dumps(event, default=str) + "\n"
        except Exception as exc:  # report a short message to the page; keep the detail in the server log
            log.exception("planning failed")
            yield json.dumps({"type": "error", "message": f"{type(exc).__name__}: {str(exc)[:160]}"}) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson")


# Serve the built React app when it exists (run `npm run build` in web/).
DIST = Path(__file__).resolve().parent.parent / "web" / "dist"
if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="web")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="info")
