import { describe, expect, it } from "vitest";
import { polygon } from "@turf/helpers";
import {
  buildBudgetSummary,
  calculateEmberCostUsd,
  EMBER_PRICING,
  estimateNaiveHighCostUsd,
} from "@/lib/ember/pricing";
import { computeNWayOverlap, filterPlacesInZone } from "@/lib/geo/filter";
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

describe("Expanded Miami & Bay Area showcase + instant local autocomplete", () => {
  it("contains 140+ unique venues spanning Greater Miami and the Bay Area", () => {
    expect(SF_CURATED_PLACES.length).toBeGreaterThanOrEqual(140);
    const ids = new Set(SF_CURATED_PLACES.map((p) => p.id));
    expect(ids.size).toBe(SF_CURATED_PLACES.length);
  });

  it("returns instant local matches on prefix keystrokes like Wynwood, South Beach & Marina", () => {
    const wyn = searchLocalBayAreaIndex("Wynw", 5);
    expect(wyn.length).toBeGreaterThan(0);
    expect(wyn[0].label.toLowerCase()).toContain("wynwood");

    const sobe = searchLocalBayAreaIndex("South Be", 5);
    expect(sobe.length).toBeGreaterThan(0);

    const marina = searchLocalBayAreaIndex("Marina", 5);
    expect(marina.length).toBeGreaterThan(0);
    expect(marina[0].label.toLowerCase()).toContain("marina");
  });

  it("keeps cached rubric > 4,000 chars to trigger prompt caching", () => {
    expect(PLACE_TRIAGE_RUBRIC.length).toBeGreaterThan(4000);
  });
});

describe("N-way geospatial overlap & fairness metrics", () => {
  const polyA = polygon([
    [
      [-122.44, 37.75],
      [-122.40, 37.75],
      [-122.40, 37.79],
      [-122.44, 37.79],
      [-122.44, 37.75],
    ],
  ]);
  const polyB = polygon([
    [
      [-122.43, 37.76],
      [-122.39, 37.76],
      [-122.39, 37.80],
      [-122.43, 37.80],
      [-122.43, 37.76],
    ],
  ]);
  const polyC = polygon([
    [
      [-122.435, 37.755],
      [-122.405, 37.755],
      [-122.405, 37.785],
      [-122.435, 37.785],
      [-122.435, 37.755],
    ],
  ]);
  const polyDOut = polygon([
    [
      [-122.28, 37.80],
      [-122.25, 37.80],
      [-122.25, 37.83],
      [-122.28, 37.83],
      [-122.28, 37.80],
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
});
