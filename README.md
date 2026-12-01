# EmberReach

**Network-Aware Isochrones + Custom Multimodal Place Intelligence — powered by Meta `muse-ember-1.0` on a \$10 budget.**

Built for the [Muse Ember Hackathon](https://cerebralvalley.ai/e/muse-ember-hackathon) (Nov 23 – Dec 2, 2026).

---

## What It Does

EmberReach reimagines two enterprise geospatial experiences—**network-aware reachability polygons (Isochrones)** and **in-app themed place cards (Places UI Kit Pro)**—as an open, developer-customizable AI application powered by `muse-ember-1.0`:

1. **Real Road-Network Isochrones & N-Person Fair Meetups (1–12 Origins):**
   - Search any origin with **live as-you-type autocomplete** (Google Places `places:autocomplete` + Details Essentials `location,formattedAddress` when configured, plus an instant zero-latency Bay Area index), drop pins on the map, or use GPS.
   - Add as many people as you want (`A`–`L`), each with their own travel mode (`Walk`, `Bike`, `Drive`) and time budget (`5–45 min`).
   - Fetches real road-network GeoJSON boundaries from **Valhalla** (with in-flight deduplication and concurrency throttling) and computes the exact **N-way Turf.js overlap polygon**—plus automatic **maximum-subset partial overlap detection** and 1-click recovery actions (`Give D +10 min`, `Faster mode`, `Search without D`) whenever one person falls outside the group's reach.
2. **Custom Multimodal Place Intelligence (`muse-ember-1.0`):**
   - Unlike fixed preset filters, type *any* natural-language criteria and custom theme chips (e.g., *"Outlets & Wi-Fi"*, *"Heated Patio"*, *"Easy Conversation"*, *"Dog Friendly"*).
   - Muse Ember inspects venue photos (512 px) and verbatim reviews in parallel batches to score every reachable venue, tag individual photos & review quotes to your themes, and power an **in-app Google Maps–style detail sheet** with dynamic theme-filtered carousels, per-person travel fairness breakdowns, and multi-person directions links.
3. **Budget-Engineered for \$10:**
   - **Stage 1 (Prompt Cache Priming):** A stable >1,500-token scoring rubric in `role: "developer"` with `prompt_cache_key` warms Meta's **\$0.004 / 1M cached input tier** (96% discount) on Batch 1 so Batches 2..N run in parallel off warm cache.
   - **Stage 2 (`reasoning_effort: "minimal"`):** Batched multimodal triage (5 venues/call, 512 px images in `role: "user"`, strict `json_schema`) screens up to 25 reachable venues for fractions of a cent.
   - **Stage 3 (`reasoning_effort: "medium"`):** Only the top 4 finalists escalate for head-to-head comparison, N-person travel-time fairness notes, and candid trade-offs.
   - **Live \$10 Budget Ledger + Disk Cache:** Tracks exact `prompt_tokens`, `cached_tokens`, `completion_tokens`, `reasoning_tokens`, cost vs. naive `high`-effort baseline, and caches responses locally in `.ember-cache/` so UI iteration costs \$0.00. Open `?dev=1` to inspect the full live budget receipt, API key modal, and data-source switches.

---

## Quick Start

```bash
npm install
cp .env.example .env.local
# Add your Meta Model API key to .env.local:
# MODEL_API_KEY=your_key_here
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On `localhost` / dev mode, the live **Muse Ember \$10 receipt ledger** and developer settings are shown automatically (use `?dev=0` to preview the stripped production UI; in production deployments, pass `?dev=1` to reveal them).

- **Zero Google key required for judges:** Ships with a curated **128-venue Greater Miami & South Florida showcase** (from Fort Lauderdale/Las Olas, Hollywood, Aventura, Sunny Isles & Bal Harbour through Little River/MiMo, Wynwood, Design District, South Beach, Brickell, Little Havana, Doral & Hialeah down to Coral Gables, Coconut Grove, Key Biscayne, South Miami, Pinecrest, Kendall & Homestead), 30 instant local hubs, OpenFreeMap Google-styled Light/Dark vector tiles, and free Valhalla road-network isochrones—plus automatic **Live Google Maps (Light & Dark)** and **Live Google Places** worldwide whenever `GOOGLE_MAPS_API_KEY` / `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` are set.
- You can also paste `MODEL_API_KEY` directly in the `?dev=1` **API Key** modal for a browser session without editing `.env.local`.

## Verification

```bash
npm run typecheck
npm test
npm run build
```
