# FloodGuard — AI-Powered Flood Intelligence, Safe Evacuation & Automated Early-Warning Platform

[![MongoDB](https://img.shields.io/badge/MongoDB-2dsphere%20GeoJSON-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Express.js](https://img.shields.io/badge/Express.js-4.x-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=111827)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Three.js / WebGL](https://img.shields.io/badge/Three.js-WebGL-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Turf.js](https://img.shields.io/badge/Turf.js-booleanIntersects-6C4?logo=mapbox&logoColor=white)](https://turfjs.org/)
[![Google Gemini AI](https://img.shields.io/badge/Google-Gemini%20AI-4285F4?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Meta WhatsApp Cloud API](https://img.shields.io/badge/Meta-WhatsApp%20Cloud%20API-25D366?logo=whatsapp&logoColor=white)](https://developers.facebook.com/docs/whatsapp/cloud-api/)

**Architecture:** React 18 + Vite client, Express 4 API, MongoDB geospatial collections, and scheduled Node services. Residents, authorities, and responders share one authenticated workspace. Flood polygons stay in GeoJSON. Route safety is computed on the server. WhatsApp delivery stays behind explicit consent and approved Meta templates.

> **Decision-support notice.** Forecasts and mapped polygons can be incomplete or delayed. A route that avoids the flood polygons currently stored by FloodGuard is not a guarantee of road safety. Follow local emergency authorities. Do not enter floodwater. FloodGuard does not issue evacuation orders.

## Executive overview

Flood warnings usually arrive as separate forecasts, maps, community reports, and phone calls. FloodGuard puts those signals in one role-aware platform so a resident can see what is mapped nearby, compare a driving route against active flood polygons, and receive an opt-in WhatsApp notice when a stored watch or critical zone has a predicted date inside the next ten days.

The platform connects four layers:

1. **Hydrological telemetry.** A `node-cron` job reads Open-Meteo weather and flood APIs for configured monitor locations. Nominatim is used only when a location is given as a place query instead of coordinates. Daily precipitation and river-discharge points are upserted into `WeatherTelemetry`.
2. **Spatial flood polygons.** Authorities publish verified GeoJSON polygons on `FloodZone`. Geometry is indexed with MongoDB `2dsphere`. Ingestion does not invent flood boundaries from forecast points.
3. **Flood-avoiding evacuation routing for residents.** The citizen route endpoint asks the public OSRM service for up to three driving candidates, then uses Turf.js `booleanIntersects` to mark any candidate that crosses an active watch or critical polygon. The API prefers an unblocked candidate. It does not synthesize a waypoint detour when every candidate intersects a flood zone.
4. **Ten-day automated WhatsApp early warning.** An hourly agent matches opted-in residents whose registered or current location falls near an active watch or critical polygon with a predicted date in the next ten days. Google Gemini writes a short factual guidance sentence from those stored facts. Meta WhatsApp Cloud API sends an approved template. A fixed fallback sentence is used when Gemini is unavailable. Without Meta credentials, the attempt is logged as `simulated` and nothing is delivered.

Accounts are `citizen`, `authority`, or `responder` (plus a legacy `volunteer` role that is closed to new public signup). Evacuation RBAC normalizes `citizen` to the `user` alias, so safe-route planning is enforced on the server for residents only.

## System architecture and data flow

```mermaid
flowchart LR
  subgraph Sources
    OM[Open-Meteo weather and flood APIs]
    NOM[Nominatim]
    OSRM[OSRM driving routes]
    GEM[Google Gemini]
    META[Meta WhatsApp Cloud API]
  end

  subgraph Client[React client]
    GLOBE[Tactical Hydro-Command UI and WebGL flood-alert globe]
    USER[Resident dashboard and safe evacuation router]
    AUTH_UI[Authority command dashboard]
    RESP_UI[Responder SOS dispatch dashboard]
  end

  subgraph API[Express API]
    RBAC[JWT RBAC: user / authority / responder]
    INGEST[node-cron live ingestion every 15 minutes]
    ROUTE[Citizen-only evacuation endpoint]
    SAFETY[Turf.js booleanIntersects]
    AGENT[10-day WhatsApp AI agent]
  end

  subgraph MongoDB[MongoDB 2dsphere]
    ZONES[(FloodZone GeoJSON)]
    TELEMETRY[(WeatherTelemetry)]
    USERS[(User)]
    ROUTES[(EvacuationRoute)]
    INCIDENTS[(IncidentReport and Assistance)]
    WLOG[(WhatsAppAlertLog)]
  end

  GLOBE --> RBAC
  USER --> RBAC
  AUTH_UI --> RBAC
  RESP_UI --> RBAC
  INGEST --> OM
  INGEST -->|place query only| NOM
  INGEST --> TELEMETRY
  AUTH_UI -->|verified polygons| ZONES
  USER -->|residents only| ROUTE
  ROUTE --> OSRM
  ROUTE --> SAFETY
  SAFETY --> ZONES
  ROUTE --> ROUTES
  AGENT --> ZONES
  AGENT --> USERS
  AGENT --> GEM
  AGENT --> META
  AGENT --> WLOG
  META -->|signed webhook replies| AGENT
```

### How a request moves

- Login issues an HttpOnly `floodguard_token` cookie. Protected routes verify the JWT and reject pending, suspended, or rejected accounts.
- `server/src/middleware/rbac.js` normalizes `citizen` to `user`. `POST /api/evacuation/route` allows only that resident role.
- Nearby flood, report, shelter, and user queries use `2dsphere` indexes. GeoJSON coordinates are `[longitude, latitude]`.
- Live ingestion runs once at startup, then every 15 minutes. The WhatsApp forecast scan runs at startup and then hourly.
- The signed WhatsApp webhook accepts the supported `STATUS` and `SAFE ROUTE` replies and answers from nearby stored zones plus Gemini, with a factual fallback.

## Key features by role

### Tactical Hydro-Command design system and 3D WebGL engine

- Dark operational theme in `client/src/styles/theme.css`, Tailwind (`client/tailwind.config.cjs`), and shared motion primitives (`TacticalCard`, page transitions, staggered lists).
- Authentication uses `FloodAlertScene`: a React Three Fiber / Three.js WebGL globe with bloom, driven by sign-in state.
- Framer Motion respects the user reduced-motion setting.

### Normal user dashboard and safe evacuation router

- Residents land on `CitizenDashboard` with nearby flood zones, community context, shelters, and assistance entry points.
- `UnifiedFloodMap` is the shared Leaflet GIS surface. The evacuation planner is rendered only for the citizen role.
- The planner searches a destination with Nominatim, requests up to three OSRM candidates, and shows which candidates `booleanIntersects` marks as blocked by watch or critical polygons.
- The same restriction is enforced by `allowRoles('user')`. Authority and responder clients do not receive the planner, and their tokens cannot call the route endpoint.
- Residents can file observations, confirm reports, request assistance, and manage WhatsApp consent.

### Authority command dashboard

- `AuthorityDashboard` reviews regional polygons, telemetry, reports, shelters, and operational KPIs.
- Authorities create verified GeoJSON flood-zone polygons and manage advisories and shelter records.
- Authorities approve or reject responder accounts and can download verification documents stored outside the public upload directory.

### Emergency responder SOS dispatch dashboard

- `ResponderDashboard` lists assistance requests and locations for the signed-in responder.
- Status moves through the assistance workflow (`Accepted`, `In Progress`, `Completed`, and the other states the API allows for that role).
- Responders can publish non-official alerts. They cannot open the resident evacuation planner.

### Two-way WhatsApp AI agent

- Forecast alerts target residents who consented, enabled WhatsApp notifications, have a phone number, and sit inside a 10 km buffer of a qualifying polygon.
- Gemini is constrained to the matched database facts. It does not invent evacuation orders or contact details.
- Meta delivery uses approved templates (`META_WHATSAPP_ALERT_TEMPLATE` with seven body parameters, and a one-time welcome template after login).
- Inbound `STATUS` and `SAFE ROUTE` replies are verified with the app secret before any reply is generated.
- Every attempt is written to `WhatsAppAlertLog` with an idempotency key.

## Database schema reference

Models live in [`server/src/models.js`](server/src/models.js).

| Collection | Role in the platform |
| --- | --- |
| `User` | Identity, bcrypt password, role (`citizen`, `authority`, `responder`, `volunteer`), account status, address, `2dsphere` location points, and WhatsApp consent. |
| `FloodZone` | Active `safe` / `watch` / `critical` GeoJSON polygons, optional rainfall, discharge, and water-level metrics, predicted date, and source. Geometry uses a `2dsphere` index. |
| `WeatherTelemetry` | Daily Open-Meteo precipitation and river-discharge points for each monitor location. Unique on location, forecast date, and source. |
| `EvacuationRoute` | Resident, origin, destination, status (`safe-route-found`, `all-routes-blocked`, `no-route`), and candidate geometries with blocked-zone references. |
| `IncidentReport` | Geospatial SOS / incident record with assignment status. The live responder board uses the `Assistance` workflow. |
| `WhatsAppAlertLog` | Idempotent forecast, reply, and welcome events, provider message id, and `processing` / `sent` / `simulated` / `failed`. |
| `Report`, `Confirmation`, `Assistance`, `Shelter`, `Alert` | Community observations, confirmations, dispatch, shelter capacity, and advisories. |
| `PhoneVerification` | Short-lived phone OTP challenge. The TTL index expires the document. |

## Folder structure

```text
FloodGuard/
├── .gitignore
├── README.md
├── package.json
├── package-lock.json
├── client/
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.cjs
│   ├── tailwind.config.cjs
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── AuthMotionCard.jsx
│       ├── api.js
│       ├── main.jsx
│       ├── styles.css
│       ├── components/
│       │   ├── 3d/FloodAlertScene.jsx
│       │   ├── map/UnifiedFloodMap.jsx
│       │   ├── map/UnifiedFloodMap.css
│       │   ├── motion/MotionPrimitives.jsx
│       │   └── AppLayout.jsx
│       ├── pages/
│       │   ├── AuthPage.jsx
│       │   ├── CitizenDashboard.jsx
│       │   ├── AuthorityDashboard.jsx
│       │   ├── ResponderDashboard.jsx
│       │   ├── RoleDashboardShared.jsx
│       │   ├── DashboardPage.jsx
│       │   ├── DashboardForecast.jsx
│       │   ├── MapTerrainScene.jsx
│       │   ├── SimulationPage.jsx
│       │   └── SimulationScene.jsx
│       └── styles/theme.css
└── server/
    ├── .env.example
    ├── package.json
    ├── scripts/
    │   ├── seed-demo.js
    │   └── seedFloodZones.js
    ├── src/
    │   ├── index.js
    │   ├── models.js
    │   ├── services.js
    │   ├── phone.js
    │   ├── authority-enrollment.js
    │   ├── middleware/rbac.js
    │   ├── routes/
    │   │   ├── evacuation.js
    │   │   ├── flood.js
    │   │   └── whatsapp.js
    │   └── services/
    │       ├── liveDataIngestion.js
    │       ├── routeSafety.js
    │       └── whatsappAgent.js
    └── test/
        ├── account-status.test.js
        ├── authority-enrollment.test.js
        ├── flood-intelligence.test.js
        ├── msg91.test.js
        └── phone.test.js
```

There is no `server/models/` directory. Schemas are `server/src/models.js`. Routes and services are under `server/src/routes/` and `server/src/services/`.

## Local setup and installation

### Requirements

- Node.js 20 or newer and npm
- MongoDB running locally, or a MongoDB Atlas connection string
- A Gemini API key only if you want Gemini-backed guidance; several paths already have non-AI fallbacks
- Meta WhatsApp Cloud API credentials and approved templates only if you want real message delivery

### Clone and install

```powershell
git clone https://github.com/ThejasSN130/FloodGuard.git
cd FloodGuard
npm install
npm --prefix server install
npm --prefix client install
```

### Configure environment files

```powershell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

Generate a private JWT secret of at least 32 bytes and paste it into `server/.env`:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set `MONGODB_URI` if you are not using the local default `mongodb://127.0.0.1:27017/floodguard`. Leave Meta, Gemini, and MSG91 values empty until you have real credentials. Never commit `.env`, `.env.local`, or `.env.*.local`.

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | Client | API base URL. Defaults to `http://localhost:5000/api`. Do not put secrets in `VITE_*` variables. |
| `PORT` | Server | API port. Defaults to `5000`. |
| `NODE_ENV` | Server | `production` enables the secure auth cookie and blocks demo flood polygons from routing. |
| `MONGODB_URI` | Server | MongoDB connection string. |
| `JWT_SECRET` | Server | Required. At least 32 characters. |
| `JWT_EXPIRES_IN` | Server | Token lifetime. Defaults to `7d`. |
| `CLIENT_ORIGIN` | Server | CORS origin. Defaults to `http://localhost:5173`. |
| `AUTHORITY_ENROLLMENT_SECRET` | Server | Required to open authority signup. At least 32 bytes. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Server | Optional Gemini access for guidance, screening, and the Ganga assistant. |
| `FLOODGUARD_MONITOR_LOCATIONS` | Server | JSON array of forecast locations. Built-in examples are representative coordinates, not official gauges. |
| `NOMINATIM_USER_AGENT` | Server | User-Agent for backend geocoding. |
| `FLOODGUARD_ROUTER_URL` | Server | Link included in WhatsApp route guidance. |
| `META_WHATSAPP_ACCESS_TOKEN`, `META_WHATSAPP_PHONE_NUMBER_ID` | Server | Required for real sends. |
| `META_WHATSAPP_API_VERSION` | Server | Graph API version. Defaults to `v22.0`. |
| `META_WHATSAPP_ALERT_TEMPLATE` | Server | Approved template with seven body parameters. |
| `META_WHATSAPP_WELCOME_TEMPLATE` | Server | Approved one-parameter welcome template. |
| `META_WHATSAPP_TEMPLATE_LANGUAGE` | Server | Template language code. |
| `META_WHATSAPP_APP_SECRET`, `META_WHATSAPP_VERIFY_TOKEN` | Server | Webhook signature and verification. |
| `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` | Server | Phone OTP delivery. |
| `SEED_DEMO_DATA`, `DEMO_SEED_BATCH_ID` | Server | Demo seed scripts run only when `SEED_DEMO_DATA=YES`. |

Welcome template body expected by the agent:

```text
Hi {{1}}, welcome to FloodGuard! We're glad you're here. Sign in to view local flood updates and community support.
```

### Run both apps

From the repository root:

```powershell
npm run dev
```

Or in two terminals:

```powershell
npm --prefix server run dev
npm --prefix client run dev
```

- Web client: http://localhost:5173
- API health: http://localhost:5000/api/health

The API connects to MongoDB, starts the first forecast sync, then repeats every 15 minutes. The WhatsApp scan starts with the API and then runs hourly.

### Tests and production build

```powershell
npm --prefix server test
npm --prefix client run build
```

Demo seed data is illustrative and is excluded from production routing and scheduled alerts:

```powershell
npm --prefix server run seed:demo
npm --prefix server run seed:flood-zones
```

## Important API routes

Authenticated routes use the HttpOnly session cookie.

| Method and route | Access | Purpose |
| --- | --- | --- |
| `POST /api/auth/register`, `POST /api/auth/login` | Public, rate-limited | Create an account and start a session. |
| `GET` / `PATCH /api/auth/me`, `POST /api/auth/logout` | Authenticated | Profile and logout. |
| `GET /api/flood/zones`, `GET /api/flood/telemetry` | Authenticated | Stored polygons and forecast telemetry. |
| `POST /api/flood/zones` | Authority | Add a validated GeoJSON flood polygon. |
| `POST /api/evacuation/route` | Resident (`user` / `citizen`) only | Compare OSRM candidates with active flood polygons. |
| `GET` / `POST /api/whatsapp/webhook` | Meta | Verify the webhook and process signed inbound messages. |
| `GET /api/health` | Public | API and MongoDB readiness. |

Reports, assistance, shelters, advisories, account approval, and the Ganga assistant are mounted from `server/src/index.js`.

## Security and operations

- `.gitignore` excludes `node_modules/`, `.env`, `.env.local`, `.env.*.local`, `dist/`, `build/`, `.DS_Store`, `*.log`, `.vscode/`, uploads, and private verification documents. `.env.example` templates stay tracked.
- `server/.env` is present only on a local machine and is not part of the repository.
- Rotate any credential that has been pasted into a chat, committed, or shared.
- Before a public deployment, use HTTPS, a production database, secure cookies, object storage for uploads, backups, rate limits, and least-privilege Gemini and Meta credentials.
- The public OSRM endpoint and Nominatim have availability and usage limits. Respect Nominatim's usage policy.
