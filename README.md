# LocalLead AI

**Autonomous B2B lead generation and outreach for local businesses — 100% free, no paid APIs, no subscriptions.**

LocalLead AI searches OpenStreetMap for real local businesses in Pakistan, audits their websites over live HTTP,
finds the gaps that cost them customers, scores the opportunity, and writes a ready-to-send WhatsApp or email pitch.
It runs on a schedule, 24/7, from your own machine.

![stack](https://img.shields.io/badge/Node-24-3c873a) ![frontend](https://img.shields.io/badge/React-18-61dafb) ![data](https://img.shields.io/badge/data-OpenStreetMap-c9f45a) ![cost](https://img.shields.io/badge/cost-%C2%A30-brightgreen)

---

## Why it is free

| Job | Service | Cost |
| --- | --- | --- |
| Business discovery | OpenStreetMap — Photon + Nominatim (Overpass when reachable) | Free, no key |
| Website audit | Direct HTTP fetch + HTML parsing | Free |
| Email verification | DNS MX lookup (Google + Cloudflare resolvers) | Free |
| Pitch writing | Built-in deterministic copywriter | Free |
| Optional AI phrasing | Gemini or OpenAI, only if you add your own key | Free tier / optional |
| Email sending | Your Gmail account + Google App Password | Free (Gmail limits apply) |
| WhatsApp | `wa.me` / `whatsapp://` deep links | Free |
| Storage | Local JSON in `backend/data` | Free |
| Automation (optional) | Self-hosted n8n in Docker, loopback only | Free |

There is **no Google Places API**, no paid scraping service and no credit card anywhere in the flow.

---

## Quick start

**Requirements:** Node.js 20+ (tested on 24), npm, Windows/macOS/Linux.

```bash
# 1. install
cd backend  && npm install
cd ../frontend && npm install

# 2. configure (optional for discovery, required for email)
cd ../backend
copy .env.example .env
# edit .env with your Gmail app password

# 3. run both apps
cd ..
start.bat          # Windows: opens backend + frontend in two windows
```

Manual start:

```bash
# terminal 1
cd backend && npm run dev      # http://localhost:5000

# terminal 2
cd frontend && npm run dev     # http://localhost:3000
```

Production build:

```bash
npm run build                  # builds backend + frontend
cd backend && npm start        # serves the built UI on http://localhost:5000
```

---

## What happens on every sweep

1. **Discover** — geocode the campaign city, then query Photon (and Overpass when it responds) for the chosen
   category inside the campaign radius. Up to 20 real OSM records per run, deduplicated by name + city + address.
2. **Audit** — fetch the business website live: status code, HTTPS, load time, mobile viewport, booking/ordering
   widgets. Sites that block bots (401/403/405/429/503) are marked `UNKNOWN`, never `BROKEN`.
3. **Research** — read the page for a public email, phone, social links and tech hints. Emails are MX-checked;
   nothing is invented.
4. **Score** — 0–100 opportunity score: no website (30), outdated/broken (15), missing booking (15), reachable
   phone (15), verified email (10), social presence (10), profile completeness (5).
5. **Pitch** — write a WhatsApp message and an email with a real observation, one clear ask and an unsubscribe
   footer. Add a Gemini/OpenAI key for optional variation; otherwise the free copywriter is used.
6. **Outreach** — email leads at/above the threshold (manual or auto), respecting the daily cap and drip interval.
   WhatsApp opens a prefilled chat; **you press send**, then confirm in the app.

The scheduler ticks every 30 seconds, honours each campaign's own interval, and never runs two sweeps at once.

---

## Truthfulness rules (important)

- Every business comes from a live OSM record. There are **no generated names, ratings or phone numbers**.
- Emails are only used when found in OSM or on the business's own public page, and only after an MX check.
- A website that refuses automated requests is `UNKNOWN`, not "broken".
- WhatsApp cannot be auto-sent by any free tool. The app opens the chat with the text prefilled, marks the lead
  `OPENED`, and only marks it `SENT` when you confirm you pressed send.
- "Refresh" re-reads the OSM element and re-audits the live site, so details stay current.

---

## Email setup (Gmail)

1. Enable 2-Step Verification on your Google account.
2. Create an App Password at <https://myaccount.google.com/apppasswords>.
3. Put your address in `SMTP_USER` and the 16-character password in `SMTP_PASS` inside `backend/.env`
   (or use Settings → Email in the UI).
4. Use Settings → Email → **Test connection** to verify.

The app enforces a daily cap and a drip interval, re-checks MX right before sending, and maintains a permanent
suppression list. The unsubscribe link in every email removes the business from all future outreach.

---

## Project layout

```
backend/
  src/agents/        discovery, website audit, research, scoring, pitch, outreach
  src/orchestrator/  scheduler + enrichment pipeline
  src/api/           REST routes
  src/db/            JSON storage, dedupe, suppression, runtime counters
  data/              leads.json, campaigns.json, logs.json, settings.json, ...
frontend/
  src/pages/         Dashboard, Leads, Campaigns, Activity
  src/components/    drawer, modals, UI kit
  src/lib/           typed API client, formatting
```

The backend serves `frontend/dist` automatically when it exists, so production is a single process on port 5000.

---

## API (short version)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness + data source |
| GET | `/api/meta` | Cities, categories, channels |
| GET | `/api/stats` | Dashboard counters |
| GET | `/api/leads` | Filter, search, sort, paginate |
| GET | `/api/leads/:id` | Full lead |
| PATCH | `/api/leads/:id` | Notes, phone, email (triggers MX check) |
| POST | `/api/leads/:id/refresh` | Re-read OSM + re-audit |
| POST | `/api/leads/:id/pitch` | Regenerate pitch |
| POST | `/api/leads/:id/email` | Send email |
| POST | `/api/leads/:id/whatsapp` | Build prefilled WhatsApp link |
| POST | `/api/leads/:id/whatsapp/sent` | Confirm manual send |
| POST | `/api/leads/bulk` | Bulk delete / opt-out |
| GET/POST | `/api/campaigns` | List / create or update |
| POST | `/api/campaigns/:id/run` | Run one campaign |
| POST | `/api/campaigns/run-all` | Run every active campaign |
| GET/POST | `/api/settings` | Read (secrets masked) / save |
| POST | `/api/settings/test-email` | Verify SMTP |
| POST | `/api/settings/test-llm` | Generate a test pitch |
| GET | `/api/logs` | Activity feed |

All responses use `{ success, data }`; errors use `{ success: false, error }`.

---

## Optional n8n automation

n8n can schedule checks, send you alerts, or connect LocalLead to other tools. It is orchestration only: discovery,
auditing, scoring, pitch writing, suppression, and sending stay in LocalLead AI.

```powershell
# start LocalLead first, then:
npm run n8n:start
```

Open <http://localhost:5678>. The included workflow calls `/api/stats` through a loopback-only bridge and returns a
health summary; it never sends outreach. See [`automation/README.md`](automation/README.md) for setup, import, security,
and stop instructions.

---

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | no | Default `5000` |
| `HOST` | no | Default `127.0.0.1`; set `0.0.0.0` for LAN access (no auth) |
| `APP_URL` | no | Used in unsubscribe links, default `http://localhost:5000` |
| `SMTP_HOST` / `SMTP_PORT` | no | Default Gmail `smtp.gmail.com:587` |
| `SMTP_USER` / `SMTP_PASS` | for email | Gmail address + App Password |
| `SENDER_NAME` / `SENDER_EMAIL` / `SENDER_TITLE` | no | Pitch signature |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | no | Optional AI writer |

Settings saved in the UI live in `backend/data/settings.json` and override these defaults.

---

## Known limits

- OSM coverage varies by area. Sparse categories may return few contactable businesses — that is real data,
  not an error. Increase the radius or try a neighbouring city.
- Overpass is rate-limited on some networks. The app probes it and falls back to Photon + Nominatim automatically.
- WhatsApp Web may ask you to scan a QR code the first time. Sending is always a human action.
- Gmail free accounts have daily sending limits; keep the cap conservative (20–40/day) to protect deliverability.
- Discovery respects a 75-second enrichment budget per sweep; remaining `DISCOVERED` leads are finished on later ticks.

---

## License

Application code: MIT. Business data: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
