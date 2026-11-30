# EmberReach

**Network-Aware Isochrones + Custom Multimodal Place Intelligence — powered by Meta `muse-ember-1.0` on a \$10 budget.**

Built for the [Muse Ember Hackathon](https://cerebralvalley.ai/e/muse-ember-hackathon) (Nov 23 – Dec 2, 2026).

---

## What It Does

EmberReach reimagines two enterprise geospatial experiences—**network-aware reachability polygons (Isochrones)** and **in-app themed place cards (Places UI Kit Pro)**—as an open, developer-customizable AI application powered by `muse-ember-1.0`:

1. **Real Road-Network Isochrones & 2-Person Fair Meetups:**
   - Drop 1 or 2 pins anywhere on the MapLibre map, choose travel mode (`Walking`, `Cycling`, `Driving`), time window (`5–30 min`), and optional **Reverse (Inbound) Isochrone**.
   - Fetches real road-network GeoJSON boundaries from **Valhalla** (zero map/routing keys required) and clips the exact **2-person overlap polygon** with Turf.js.
2. **Custom Multimodal Place Intelligence (`muse-ember-1.0`):**
   - Unlike fixed preset filters, type *any* natural-language criteria and custom theme chips (e.g., *"Outlets & Wi-Fi"*, *"Heated Patio"*, *"Easy Conversation"*, *"Dog Friendly"*).
   - Muse Ember inspects venue photos (512 px) and verbatim reviews in parallel batches to score every reachable venue, tag individual photos & review quotes to your themes, and power an **in-app Places detail sheet** with dynamic theme-filtered carousels and one-click meetup invites.
3. **Budget-Engineered for \$10:**
   - **Stage 1 (Prompt Cache Priming):** A stable >1,500-token scoring rubric in `role: "developer"` with `prompt_cache_key` warms Meta's **\$0.004 / 1M cached input tier** (96% discount) on Batch 1 so Batches 2..N run in parallel off warm cache.
   - **Stage 2 (`reasoning_effort: "minimal"`):** Batched multimodal triage (5 venues/call, 512 px images in `role: "user"`, strict `json_schema`) screens all reachable venues for fractions of a cent.
   - **Stage 3 (`reasoning_effort: "medium"`):** Only the top 4 finalists escalate for head-to-head comparison, travel-time fairness notes, and candid trade-offs.
   - **Live \$10 Budget Ledger + Disk Cache:** Tracks exact `prompt_tokens`, `cached_tokens`, `completion_tokens`, `reasoning_tokens`, cost vs. naive `high`-effort baseline, and caches responses locally in `.ember-cache/` so UI iteration costs \$0.00.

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

- **Zero extra keys required:** Ships with a curated 33-venue San Francisco showcase dataset, free CARTO basemap tiles, and free Valhalla road-network isochrones—plus **Live OSM** mode anywhere on Earth and optional **Live Google Places** mode if `GOOGLE_MAPS_API_KEY` is set.
- You can also paste `MODEL_API_KEY` directly in the top-right **API Key** modal for a browser session without editing `.env.local`.

## Verification

```bash
npm run typecheck
npm test
npm run build
```
