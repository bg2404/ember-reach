import { describe, expect, it } from "vitest";
import { polygon } from "@turf/helpers";
import {
  buildBudgetSummary,
  calculateEmberCostUsd,
  EMBER_PRICING,
  estimateNaiveHighCostUsd,
} from "@/lib/ember/pricing";
import {
  applyRoutedTravelTimes,
  computeNWayOverlap,
  filterPlacesInZone,
} from "@/lib/geo/filter";
import { PLACE_TRIAGE_RUBRIC } from "@/lib/ember/rubric";
import { SF_CURATED_PLACES } from "@/lib/data/sf-places";
import { DEMO_PRESETS } from "@/lib/data/presets";
import { searchLocalBayAreaIndex } from "@/lib/data/local-places-index";

describe("Muse Ember pricing calculator", () => {
  it("computes standard <=200K pricing with $0.004/1M cached input", () => {
    const res = calculateEmberCostUsd({
      promptTokens: 100_000,
      cachedTokens: 80_000,
      completionTokens: 10_000,
    });
    expect(res.under200kTier).toBe(true);
    expect(res.costUsd).toBeCloseTo(0.00732, 6);
  });

  it("applies 3x long-context cliff strictly above 200K tokens", () => {
    const under = calculateEmberCostUsd({
      promptTokens: 200_000,
      cachedTokens: 0,
      completionTokens: 10_000,
    });
    const over = calculateEmberCostUsd({
      promptTokens: 200_001,
      cachedTokens: 0,
      completionTokens: 10_000,
    });
    expect(under.under200kTier).toBe(true);
    expect(over.under200kTier).toBe(false);
    expect(over.costUsd).toBeGreaterThan(under.costUsd * 2.9);
  });

  it("shows substantial savings vs naive uncached high-effort baseline", () => {
    const optimized = calculateEmberCostUsd({
      promptTokens: 4_000,
      cachedTokens: 1_800,
      completionTokens: 800,
    }).costUsd;
    const naive = estimateNaiveHighCostUsd({
      promptTokens: 4_000,
      completionTokens: 800,
      batchSize: 5,
      effort: "minimal",
    });
    expect(naive).toBeGreaterThan(optimized * 5);

    const summary = buildBudgetSummary(
      [
        {
          callId: "t1",
          stage: "triage",
          effort: "minimal",
          batchSize: 5,
          imagesSent: 5,
          promptTokens: 4_000,
          cachedTokens: 1_800,
          completionTokens: 800,
          reasoningTokens: 0,
          costUsd: optimized,
          naiveHighCostUsd: naive,
          latencyMs: 500,
          fromLocalCache: false,
          under200kTier: true,
          timestamp: new Date().toISOString(),
        },
      ],
      optimized
    );
    expect(summary.cacheHitPct).toBeCloseTo(45.0, 1);
    expect(summary.runSavingsPct).toBeGreaterThan(80);
    expect(summary.budgetCapUsd).toBe(EMBER_PRICING.HACKATHON_BUDGET_CAP_USD);
  });
});

describe("Greater Miami showcase + instant local autocomplete", () => {
  it("contains 120+ unique curated Greater Miami & South Florida venues", () => {
    expect(SF_CURATED_PLACES.length).toBeGreaterThanOrEqual(120);
    const ids = new Set(SF_CURATED_PLACES.map((p) => p.id));
    expect(ids.size).toBe(SF_CURATED_PLACES.length);
    // All showcase venues belong to Greater Miami / South Florida (Homestead to Fort Lauderdale)
    expect(
      SF_CURATED_PLACES.every(
        (p) => p.lat > 25.4 && p.lat < 26.25 && p.lng > -80.6 && p.lng < -80.0
      )
    ).toBe(true);
  });

  it("returns instant local matches on Greater Miami prefix keystrokes like Wynwood, Aventura, Doral & Brickell", () => {
    const wyn = searchLocalBayAreaIndex("Wynw", 5);
    expect(wyn.length).toBeGreaterThan(0);
    expect(wyn[0].label.toLowerCase()).toContain("wynwood");

    const av = searchLocalBayAreaIndex("Avent", 5);
    expect(av.length).toBeGreaterThan(0);
    expect(av[0].label.toLowerCase()).toContain("aventura");

    const doral = searchLocalBayAreaIndex("Dora", 5);
    expect(doral.length).toBeGreaterThan(0);

    const brickell = searchLocalBayAreaIndex("Brick", 5);
    expect(brickell.length).toBeGreaterThan(0);
    expect(brickell[0].label.toLowerCase()).toContain("brickell");
  });

  it("keeps cached rubric > 4,000 chars to trigger prompt caching", () => {
    expect(PLACE_TRIAGE_RUBRIC.length).toBeGreaterThan(4000);
  });
});

describe("N-way geospatial overlap & fairness metrics", () => {
  // Overlapping Greater Miami bounding polygons (Brickell / Downtown / Wynwood)
  const polyA = polygon([
    [
      [-80.23, 25.74],
      [-80.17, 25.74],
      [-80.17, 25.82],
      [-80.23, 25.82],
      [-80.23, 25.74],
    ],
  ]);
  const polyB = polygon([
    [
      [-80.22, 25.75],
      [-80.16, 25.75],
      [-80.16, 25.83],
      [-80.22, 25.83],
      [-80.22, 25.75],
    ],
  ]);
  const polyC = polygon([
    [
      [-80.225, 25.745],
      [-80.175, 25.745],
      [-80.175, 25.815],
      [-80.225, 25.815],
      [-80.225, 25.745],
    ],
  ]);
  // Disjoint polygon far south in Key Largo
  const polyDOut = polygon([
    [
      [-80.48, 25.05],
      [-80.42, 25.05],
      [-80.42, 25.12],
      [-80.48, 25.12],
      [-80.48, 25.05],
    ],
  ]);

  it("computes full 3-way overlap and per-origin fairness metrics", () => {
    const res = computeNWayOverlap([
      { originId: "A", zone: polyA, provider: "valhalla" },
      { originId: "B", zone: polyB, provider: "valhalla" },
      { originId: "C", zone: polyC, provider: "valhalla" },
    ]);
    expect(res.hasFullOverlap).toBe(true);
    expect(res.activeZone).not.toBeNull();
    expect(res.includedOriginIds).toEqual(["A", "B", "C"]);
    expect(res.missingOriginIds).toEqual([]);

    const preset = DEMO_PRESETS.find((p) => p.origins.length >= 3)!;
    const inZone = filterPlacesInZone(
      SF_CURATED_PLACES,
      res.activeZone!,
      preset.origins
    );
    expect(inZone.length).toBeGreaterThan(5);
    expect(
      inZone.every(
        (p) =>
          Object.keys(p.travelMinutesByOrigin ?? {}).length ===
          preset.origins.length
      )
    ).toBe(true);
    expect(inZone.every((p) => typeof p.travelSpreadMinutes === "number")).toBe(true);
  });

  it("identifies partial overlap (A+B+C overlap while D is out of range)", () => {
    const res = computeNWayOverlap([
      { originId: "A", zone: polyA, provider: "valhalla" },
      { originId: "B", zone: polyB, provider: "valhalla" },
      { originId: "C", zone: polyC, provider: "valhalla" },
      { originId: "D", zone: polyDOut, provider: "valhalla" },
    ]);
    expect(res.hasFullOverlap).toBe(false);
    expect(res.activeZone).toBeNull();
    expect(res.partialZone).not.toBeNull();
    expect(res.includedOriginIds).toEqual(["A", "B", "C"]);
    expect(res.missingOriginIds).toEqual(["D"]);
    expect(res.overlapCount).toBe(3);
  });

  it("detects completely disjoint polygons cleanly without leaking polygon A", () => {
    const res = computeNWayOverlap([
      { originId: "A", zone: polyA, provider: "valhalla" },
      { originId: "B", zone: polyDOut, provider: "valhalla" },
    ]);
    expect(res.hasFullOverlap).toBe(false);
    expect(res.activeZone).toBeNull();
    expect(res.partialZone).toBeNull();
    expect(res.overlapCount).toBe(1);
  });

  it("finds exact 11-of-12 partial overlap when 12 origins have 1 outlier (no 8-origin truncation)", () => {
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
    const contours = letters.map((id, i) => ({
      originId: id,
      zone: i < 11 ? polyA : polyDOut,
      provider: "valhalla" as const,
    }));
    const res = computeNWayOverlap(contours);
    expect(res.hasFullOverlap).toBe(false);
    expect(res.overlapCount).toBe(11);
    expect(res.includedOriginIds).toEqual(letters.slice(0, 11));
    expect(res.missingOriginIds).toEqual(["L"]);
    expect(res.partialZone).not.toBeNull();
  });

  it("applies Valhalla routed travel matrix and recomputes fairness spread", () => {
    const preset = DEMO_PRESETS[0];
    const sample = filterPlacesInZone(SF_CURATED_PLACES, polyA, preset.origins).slice(0, 1);
    expect(sample.length).toBe(1);
    const targetId = sample[0].id;
    const matrix = new Map<string, Record<string, number>>([
      [targetId, { [preset.origins[0].id]: 14, [preset.origins[1].id]: 10 }],
    ]);
    const updated = applyRoutedTravelTimes(sample, preset.origins, matrix);
    expect(updated[0].travelTimeSource).toBe("routed");
    expect(updated[0].minTravelMinutes).toBe(10);
    expect(updated[0].maxTravelMinutes).toBe(14);
    expect(updated[0].travelSpreadMinutes).toBe(4);
    expect(updated[0].avgTravelMinutes).toBe(12);
  });
});
