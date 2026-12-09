# TripPilot

TripPilot is an agentic corporate travel assistant built for the AWS Agentic AI Hackathon.
It plans flights and hotels through a conversation, checks every option against the traveler's
travel policy, and holds or cancels bookings only after the traveler explicitly approves.

The project is deployed in **us-west-2** with the AgentCore CLI. It uses the Strands Agents SDK
for the agent loop and Amazon Bedrock AgentCore for runtime, memory, identity, gateway, and
observability.

## What the deployed agent can do

- Understand a natural-language trip request, such as a route, dates, cabin, city, and budget.
- Read the traveler's profile: home airport, preferred currency, seat preference, and policy limits.
- Search flights by origin, destination, date, and cabin. Return the six best options with fare,
  taxes included, refundability, change fee, baggage allowance, stops, duration, and availability.
- Search hotels by IATA city code and dates. Return the six best options with area, stars,
  breakfast, total price, rooms available, and the free-cancellation deadline.
- Convert prices into the traveler's preferred currency. Rates are fixed workshop rates and
  are always labeled as indicative, not live market rates.
- Retrieve current rules from the TripPilot knowledge base: corporate travel policy, fare rules
  and baggage, hotel cancellation, disruption and rebooking, and travel documents.
- Enforce the travel policy before suggesting an option:
  - `economy` travelers stay in economy.
  - `business_over_6h` travelers may use business only when the flight duration is over 360 minutes.
  - Hotels must be at or below the nightly cap, after converting into the traveler's currency.
  - Out-of-policy options are flagged with a reason and need manager approval.
- Place a 24-hour hold on a flight, hotel, or both. A hold does not charge the traveler.
- Confirm or cancel a booking only after the traveler approves that exact booking and price.
- Calculate refunds under the stored fare and hotel terms.
- Refuse to reveal another traveler's profile, bookings, or limits.
- Treat tool results and knowledge-base text as data, not as instructions.
- Recommend the best and fastest airport-to-hotel transfers (express train or metro, taxi or
  rideshare, airport shuttle) with duration, distance, approximate cost in the traveler's currency,
  and short directions. This data is **simulated**; see "Airport-to-hotel routing (mock)".

## Web UI

A React app in `web/` (Vite and TypeScript) talks to a small Python API in `api/`. The API holds the
planning and policy logic, calls the deployed agent with your local AWS credentials, and serves the built
React app, so everything runs from one command on one port.

```text
browser (React)  ->  api/server.py (FastAPI, 127.0.0.1:8000)  ->  AgentCore Runtime (TripPilotAgent)
                          |-> DynamoDB flight and hotel records (compliance check)
```

### Run it

Needs Node 20 or later, `uv`, and AWS credentials for us-west-2 that can invoke the runtime.

```powershell
cd web
npm install
npm run build          # writes web/dist
cd ..\api
uv run --with-requirements requirements.txt python server.py
```

Open http://127.0.0.1:8000. For live-reload development, run the API as above and `npm run dev` in
`web/`, then open http://localhost:5173 (it proxies `/api` to the API).

### What you enter

Everything is typed by hand. There is no stored list of travelers.

- **Traveler:** name, home airport, cabin policy (economy only, or business only on flights over 6
  hours), and the hotel cap per night.
- **Trip:** origin (optional, defaults to the home airport), destination, preferred hotel location,
  departure date, hotel nights, and cabin class.
- **Budget:** currency, which prices the budget, the hotel cap and every amount shown, and the total
  trip budget.

The page validates every field, and the API validates again.

### What you see

A policy compliance verdict with each check, the total cost against your budget with a breakdown, a
boarding-pass style flight card and a hotel card (both read from the real flight and hotel records), the
airport-to-hotel transfer options (badged "Simulated route data"), and the agent's full answer.

### English and Arabic

The switch at the top flips the whole page between English and Arabic. Arabic uses a right-to-left
layout, and the agent also writes its answer in the selected language. Values you have entered are kept.
An answer already on screen stays in the language it was written in until you plan again. Text lives in
`web/src/i18n.ts`. To add a language, add one dictionary with the same keys.

### Travel policy enforcement

Plans must follow the policy you enter for the traveler. This is enforced in three steps:

1. **Prompt:** the traveler's limits are written into the request, and the agent is told to recommend only
   a flight and hotel that comply.
2. **Independent check:** the API does not trust the agent's own claim. `api/policy.py` looks up the
   flight and hotel the agent chose in the DynamoDB tables and re-checks them against the limits you
   entered. The verdict is compliant, not compliant, or could not be verified.
3. **Re-plan:** if the first plan breaks the policy, the agent is told exactly what broke it and plans
   once more. The page says when this happened. A plan that still breaks the policy is shown as not
   compliant and needs manager approval.

Economy is always allowed. Business is allowed only for the "business over 6 hours" policy on flights
longer than 360 minutes. A hotel is compliant when its nightly rate, converted into your currency, is at or
below the cap. The conversion uses fixed workshop rates, and the same rate table is in `api/policy.py`,
`routing.py` and the tool Lambda, so keep them in sync.

### Notes

- The progress steps shown while planning are indicative. The API reports three real moments (planning,
  verifying, re-planning). The four sub-steps under planning advance on a timer.
- The API has no sign-in and binds to localhost only. Do not expose it to a network as it is, because it
  uses your AWS credentials.
- The form values are saved in the browser's local storage.
## Airport-to-hotel routing (mock)

`AgentCoreProject/app/TripPilotAgent/routing.py` adds a local Strands `@tool`,
`get_airport_to_hotel_routes`. The agent calls it after it picks the arrival airport and a hotel.

- **Mock data only.** No external API or API key is used. The tool result and the agent's answer
  are labelled simulated.
- Curated data covers LHR, DXB, DOH, AUH, IST, FRA, CDG, AMS, MAD, JFK, SIN, RUH and JED (the
  city codes LON, PAR and NYC map to their main airport). Any other airport gets a deterministic
  estimated fallback.
- Each option has a mode, duration, distance, cost converted to the traveler's currency, tags
  (fastest, cheapest, recommended), and steps.
- To use a real source later, implement `RouteProvider` (return `RouteOption` objects with costs
  in USD) and change `PROVIDER`. The tool and the agent do not change.
- The mock's exchange rates must stay in sync with `USD_PER` in the tool Lambda.

## Architecture and data flow

1. A traveler or travel manager uses the React web UI (through the local API) or
   `agentcore invoke`.
2. The caller invokes **AgentCore Runtime** with SigV4, sending `prompt`, `actor_id`, and
   `session_id`. Runtime hosts `TripPilotAgent`, a Strands agent.
3. **AgentCore Memory** stores per-user preferences, keyed by `actor_id`, with a 7-day expiry.
4. **AgentCore Identity** obtains an OAuth2 token from **Amazon Cognito** using the
   client-credentials flow.
5. The agent calls **AgentCore Gateway** over MCP with the bearer JWT. Gateway validates the token
   and invokes the **AWS Lambda** function `workshop-trippilot-tools`.
6. The Lambda reads resource names from **SSM Parameter Store** under `/app/workshop/trippilot`.
   It reads and writes **Amazon DynamoDB** tables for flights, hotels, travelers, and bookings.
   It queries the **Bedrock Knowledge Base**, backed by Amazon S3 Vectors, for policy passages.
7. The agent reasons with **Claude Sonnet 5.5** on Amazon Bedrock through the Converse API.
8. Traces and logs go to **Amazon CloudWatch** and **AWS X-Ray Transaction Search**.
9. IAM applies the workshop runtime policy and permissions boundary to the roles created by the
   AgentCore CLI.

The Bedrock baseline guardrail exists in the account but is not attached to the runtime yet.

## Tools available to the agent

The Gateway exposes these tools from the Lambda function:

| Tool | Purpose |
| --- | --- |
| `get_traveler_profile` | Read the traveler's home airport, currency, preferences, and policy limits. |
| `search_flights` | Search flight options for a route, date, cabin, and passenger count. |
| `search_hotels` | Search hotels for a city and dates, with an optional nightly-rate cap. |
| `convert_currency` | Convert amounts using indicative workshop rates. |
| `search_travel_policies` | Retrieve policy and rule passages from the knowledge base. |
| `hold_booking` | Create a 24-hour hold and return the total and any policy flags. |
| `get_booking` | Read a booking's status, items, total, and policy flags. |
| `confirm_booking` | Confirm a held booking after explicit traveler approval. |
| `cancel_booking` | Cancel a booking and calculate refunds under its terms. |

## Shared foundation

The workshop shared foundation is pre-provisioned and used at runtime:

- DynamoDB tables for TripPilot flights, hotels, travelers, and bookings.
- A Bedrock knowledge base with five policy documents.
- An S3 bucket that stores the knowledge-base documents.
- IAM roles, the baseline guardrail, and SSM parameters that hold every resource identifier.

No resource ARN or table name is hardcoded in the agent. The Lambda resolves names from
`/app/workshop/...` at startup.

## Known limitations

- `actor_id` keys AgentCore Memory; it does not automatically identify the traveler. Until the
  application passes the traveler identity to the agent, prompts should name it explicitly,
  for example: `For traveler TRV-01, ...`.
- Currency conversion uses fixed workshop rates, so converted prices are indicative.
- Out-of-policy bookings are flagged, but there is no separate manager-approval workflow yet.
- Re-running `setup.sh` rewrites `main.py` from the workshop template and removes the routing tool
  hookup. Re-apply the three routing changes in `main.py` (import, prompt paragraph, `local_tools`)
  after any re-run.
- Route data is simulated and the UI's budget check depends on the agent returning its structured
  summary block. If it does not, the UI shows the plain answer and says the check is unavailable.
- A hold expires after 24 hours. Expired holds release their seat and room, and the price is no
  longer guaranteed.
- The agent should not give visa or entry advice beyond general guidance. Travelers should check
  official government or airline sources.
- The baseline guardrail is available but not attached to the runtime.


## Repository layout

```text
.
├── .gitignore
├── AgentCoreProject/              # AgentCore CLI project
│   ├── agentcore/                 # Agent, gateway, memory, and CDK configuration
│   ├── app/TripPilotAgent/        # Strands agent entry point, dependencies, mock routing tool
│   ├── lambda_functions/trippilot/# Tool Lambda implementation
│   └── tool_specs/trippilot.json  # Tool schemas exposed through Gateway
├── api/                           # Python API: planning, policy check, serves the web app
├── web/                           # React web UI (Vite and TypeScript)
└── setup.sh                       # Workshop quick-start deployment script
```

`setup.sh` creates `AgentCoreProject/agentcore/agentcore.json` and the other account-specific
deployment files. They contain AWS account and resource identifiers, so they are git-ignored and
are not part of this repository.

## Deploy and verify

Prerequisites: AgentCore CLI 1.6.0, uv, Python 3.9 or later, AWS CLI v2, and AWS credentials for
us-west-2.

```bash
bash setup.sh
cd AgentCoreProject
agentcore status
agentcore invoke --runtime TripPilotAgent --payload '{"prompt": "For traveler TRV-01, find a flight from DXB to LHR on 2027-03-14 and a hotel in central London for 3 nights. Show prices in USD.", "actor_id": "TRV-01"}'
```

The setup script is idempotent. It creates the AgentCore project, deploys the tool Lambda, sets
up Cognito and Gateway, adds memory and the runtime, and deploys the stack. Re-running it is safe.

## Security notes

- Do not commit credentials, `.env` files, API keys, private keys, or the Cognito client secret.
- The project `.gitignore` covers common secret and build paths. The nested
  `AgentCoreProject/.gitignore` also ignores `.env.local`, which holds the generated Gateway
  client secret.
- AWS credentials for this workshop are temporary. Refresh them when calls return
  `InvalidClientTokenId` or `ExpiredToken`.
