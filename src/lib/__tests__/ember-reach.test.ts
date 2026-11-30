import { describe, expect, it } from "vitest";
import { polygon } from "@turf/helpers";
import {
  buildBudgetSummary,
  calculateEmberCostUsd,
  EMBER_PRICING,
  estimateNaiveHighCostUsd,
} from "@/lib/ember/pricing";
import { computeActiveZone, filterPlacesInZone } from "@/lib/geo/filter";
import { PLACE_TRIAGE_RUBRIC } from "@/lib/ember/rubric";
import { SF_CURATED_PLACES } from "@/lib/data/sf-places";
import { DEMO_PRESETS } from "@/lib/data/presets";

describe("Muse Ember pricing calculator", () => {
  it("computes standard <=200K pricing with $0.004/1M cached input", () => {
    const res = calculateEmberCostUsd({
      promptTokens: 100_000,
      cachedTokens: 80_000,
      completionTokens: 10_000,
    });
    expect(res.under200kTier).toBe(true);
    // 20K * 0.10/1M + 80K * 0.004/1M + 10K * 0.50/1M = 0.002 + 0.00032 + 0.005 = 0.00732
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

describe("Stable cached prompt rubric", () => {
  it("is long enough (>1,024 tokens ~ 4,000+ chars) to trigger prompt caching", () => {
    expect(PLACE_TRIAGE_RUBRIC.length).toBeGreaterThan(4000);
  });
});

describe("Geospatial isochrone intersection & filtering", () => {
  it("intersects two overlapping polygons and filters SF venues inside", () => {
    const polyA = polygon([
      [
        [-122.435, 37.75],
        [-122.405, 37.75],
        [-122.405, 37.785],
        [-122.435, 37.785],
        [-122.435, 37.75],
      ],
    ]);
    const polyB = polygon([
      [
        [-122.428, 37.76],
        [-122.395, 37.76],
        [-122.395, 37.795],
        [-122.428, 37.795],
        [-122.428, 37.76],
      ],
    ]);

    const { activeZone, hasOverlap } = computeActiveZone(polyA, polyB);
    expect(hasOverlap).toBe(true);

    const preset = DEMO_PRESETS[1];
    const inOverlap = filterPlacesInZone(
      SF_CURATED_PLACES,
      activeZone,
      preset.originA,
      preset.originB
    );
    expect(inOverlap.length).toBeGreaterThan(5);
    expect(inOverlap.every((p) => typeof p.travelMinutesA === "number")).toBe(true);
    expect(inOverlap.every((p) => typeof p.travelMinutesB === "number")).toBe(true);
  });

  it("detects non-overlapping polygons cleanly", () => {
    const polyA = polygon([
      [
        [-122.45, 37.75],
        [-122.44, 37.75],
        [-122.44, 37.76],
        [-122.45, 37.76],
        [-122.45, 37.75],
      ],
    ]);
    const polyB = polygon([
      [
        [-122.40, 37.79],
        [-122.39, 37.79],
        [-122.39, 37.80],
        [-122.40, 37.80],
        [-122.40, 37.79],
      ],
    ]);
    const { hasOverlap } = computeActiveZone(polyA, polyB);
    expect(hasOverlap).toBe(false);
  });
});
