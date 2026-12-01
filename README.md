# EmberReach

**AI-First N-Person Reachability & Multimodal Place Discovery — powered by Meta `muse-ember-1.0` on a $10 budget.**

**Live Demo:** [ember-reach-olive.vercel.app](https://ember-reach-olive.vercel.app) · [With live Muse Ember $10 cost receipt (`?dev=1`)](https://ember-reach-olive.vercel.app/?dev=1)

Built for the [Muse Ember Hackathon](https://cerebralvalley.ai/e/muse-ember-hackathon) (Nov 23 – Dec 2, 2026).

![EmberReach — Fair Miami Date Night Overlap & Muse Ember Decision Brief](public/screenshots/light-overview.png)

---

## Why EmberReach?

Meeting friends, dates, or teammates across a city usually breaks down in two ways: **straight-line midpoints ignore real roads**, and **fixed map filters can't answer nuanced criteria** like *"dim candlelit cocktails, easy conversation, not deafeningly loud, fair drive for all three of us."*

EmberReach reimagines two enterprise geospatial tools — **network-aware reachability polygons (Isochrones)** and **themed multimodal place cards (Places UI Kit Pro)** — as an open, **AI-first** web app engineered from day one around Meta's `muse-ember-1.0` pricing and capabilities.

---

## Key Capabilities

### 1. AI-First Natural-Language Planner (`POST /api/plan`) + 1-Click Manual Overrides
Type what you want in plain English — *"Jason in South Beach & Lucia in Little Havana, 15m drive, candlelit wine bar"*, *"Add Raul driving 20 min from Key Biscayne"*, or *"Switch to rooftop sushi instead"*.
- `muse-ember-1.0` (`reasoning_effort: "minimal"`, cached prefix `ember-planner-v1`, strict `json_schema`) emits a validated `keep | replace | patch` state edit at **~$0.00008–$0.00025 per turn**, preserving untouched people/vibes cleanly and offering an instant in-place **`Undo`** receipt.
- Click any person chip or **`Edit`** to expand the **Manual Override Drawer** (inline person naming, live as-you-type autocomplete, per-person `Walk / Bike / Drive` & `5–45 min` sliders, `Pick on map`, `+ Add person`, and custom must-have chips).
- Click **`+ New`** on the top rail to let Muse Ember generate a new saved preset from a sentence — or save your current setup to `localStorage`.

![AI-First Planner adding Raul from Key Biscayne with 3-way overlap & Undo receipt](public/screenshots/ai-planner-3way.png)

### 2. Real Road-Network N-Person Overlap (1–12 People)
- Fetches real street-network GeoJSON boundaries from **Valhalla** (with in-flight deduplication and concurrency throttling) and computes exact **N-way Turf.js v7 intersections**.
- Automatically detects **maximum-cardinality partial overlap** across all 1–12 origins (branch-and-bound pruning) and offers 1-click recovery actions (`Give Raul +10 min`, `Faster mode`, `Search without Raul`).
- Renders authentic **Google Maps (Light & Dark `ColorScheme`)** when `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is configured, with a zero-key Google-styled **OpenFreeMap / MapLibre** fallback.

### 3. Multimodal Place Intelligence & Theme-Filtered Detail Sheets
- Inspects real venue photos (512 px) and verbatim reviews to score every reachable venue, tag individual photos & review quotes to your **custom must-haves**, and power an in-app **Place Detail Sheet** with carousel controls, per-person travel fairness breakdowns, and multi-person Google Maps directions.

![Multimodal Place Detail Sheet with photo vision captions, travel fairness & multi-person Directions](public/screenshots/place-detail.png)

### 4. Engineered for the $10 Muse Ember Budget (83–91% Savings)

![Dark Mode & Live Muse Ember $10 Budget Receipt](public/screenshots/dark-mode-receipt.png)

| Stage | Endpoint / Model Config | Effort | Prompt Caching | Typical Live Cost |
| --- | --- | --- | --- | --- |
| **Stage 0: Intent Planner** | `muse-ember-1.0` · strict `json_schema` | `minimal` | `ember-planner-v1` (up to 91.7% cached @ $0.004/1M) | **$0.00008 – $0.00025** |
| **Stage 1–2: Batched Vision Triage** | 5 venues/call · 512 px photos in `role: "user"` · parallel after Batch 1 primes cache | `minimal` | `ember-triage-rubric-v1` (96% discount on cached prefix) | **~$0.0014 / batch** |
| **Stage 3: Finalist Synthesis** | Top 4 finalists only · head-to-head fairness & trade-off verdict | `medium` | `ember-synthesis-rubric-v1` | **~$0.0012 / search** |
| **Full 25-Venue Multimodal Search** | All calls guaranteed `< 200K` standard tier (avoids 3× cliff) | Mixed | Live API cache + local disk/tmp cache ($0 repeat) | **~$0.0079 (~1,200+ searches / $10)** |

- **Hard $10 Cap & Live Receipt:** Serialized spend ledger enforces the $10 deployment cap before billing and exposes a full per-call token/cache/cost breakdown automatically on `localhost` or via `?dev=1` in production.

---

## Zero-Key Greater Miami Showcase (128 Venues)

Judges do **not** need a Google Maps API key to explore the app end-to-end:
- Ships with **128 curated Greater Miami & South Florida venues across 49 neighborhoods** — from Fort Lauderdale/Las Olas, Hollywood, Aventura, Sunny Isles & Bal Harbour through Little River/MiMo, Wynwood, Design District, South Beach, Brickell, Little Havana, Doral & Hialeah down to Coral Gables, Coconut Grove, Key Biscayne, South Miami, Pinecrest, Kendall & Homestead — plus **30 instant local autocomplete hubs**.
- When `GOOGLE_MAPS_API_KEY` and `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` are set, EmberReach automatically enables **Live Google Maps (Light & Dark)** and **Live Google Places** in any city worldwide.

---

## Quick Start

```bash
npm install
cp .env.example .env.local
# Add your Meta Model API key to .env.local:
# MODEL_API_KEY=your_key_here
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
- On `localhost` / dev mode, the live **Muse Ember $10 receipt pill** and developer settings show automatically (`?dev=0` previews the clean consumer UI).
- In production deployments, append **`?dev=1`** to inspect the live receipt ledger, token/cache metrics, data-source switcher, and browser API key modal.

## Deploy on Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fbg2404%2Fember-reach&env=MODEL_API_KEY&envDescription=Meta%20Model%20API%20key%20for%20muse-ember-1.0&project-name=ember-reach)

Set environment variables in Vercel Project Settings:
- `MODEL_API_KEY` *(required for live `muse-ember-1.0`)*
- `GOOGLE_MAPS_API_KEY` *(optional — enables live Google Places worldwide; omit to use the 128-venue Greater Miami Showcase)*
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` *(optional — enables native Google Maps Light & Dark basemap; restrict by HTTP referrer to your Vercel domain)*

## Verification

```bash
npm run typecheck   # TypeScript strict check
npm test            # Vitest suite (pricing, 128-venue Miami showcase, N-way overlap)
npm run build       # Production Next.js build
```
