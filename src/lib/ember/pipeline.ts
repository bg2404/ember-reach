import type {
  AnalyzedPlace,
  BudgetSummary,
  OriginPin,
  Place,
  SynthesisSummary,
  UsageRecord,
} from "@/lib/types";
import {
  callMuseEmberJson,
  fetchImageAsDataUrl,
  getMetaApiConfig,
} from "@/lib/ember/client";
import { readLedger } from "@/lib/ember/cache";
import {
  buildBudgetSummary,
  calculateEmberCostUsd,
  estimateNaiveHighCostUsd,
} from "@/lib/ember/pricing";
import {
  FINALIST_SYNTHESIS_RUBRIC,
  PLACE_TRIAGE_RUBRIC,
  SYNTHESIS_CACHE_KEY,
  TRIAGE_CACHE_KEY,
} from "@/lib/ember/rubric";

const BATCH_SIZE = 5;
const MAX_PLACES_TO_ANALYZE = 25;

const TRIAGE_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    evaluations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          placeId: { type: "string" },
          matchScore: { type: "integer" },
          summary: { type: "string" },
          themes: { type: "array", items: { type: "string" } },
          pros: { type: "array", items: { type: "string" } },
          caveats: { type: "array", items: { type: "string" } },
          ctaLabel: { type: "string" },
          taggedPhotos: {
            type: "array",
            items: {
              type: "object",
              properties: {
                photoId: { type: "string" },
                themes: { type: "array", items: { type: "string" } },
                visualNote: { type: "string" },
              },
              required: ["photoId", "themes", "visualNote"],
              additionalProperties: false,
            },
          },
          taggedReviews: {
            type: "array",
            items: {
              type: "object",
              properties: {
                reviewId: { type: "string" },
                themes: { type: "array", items: { type: "string" } },
                quote: { type: "string" },
                sentiment: {
                  type: "string",
                  enum: ["positive", "mixed", "negative"],
                },
              },
              required: ["reviewId", "themes", "quote", "sentiment"],
              additionalProperties: false,
            },
          },
        },
        required: [
          "placeId",
          "matchScore",
          "summary",
          "themes",
          "pros",
          "caveats",
          "ctaLabel",
          "taggedPhotos",
          "taggedReviews",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["evaluations"],
  additionalProperties: false,
};

const SYNTHESIS_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    headline: { type: "string" },
    topPickId: { type: "string" },
    comparisonNote: { type: "string" },
    meetupTip: { type: "string" },
    finalists: {
      type: "array",
      items: {
        type: "object",
        properties: {
          placeId: { type: "string" },
          whyItWins: { type: "string" },
          fairnessNote: { type: "string" },
          bestTimeToGo: { type: "string" },
          tradeoff: { type: "string" },
        },
        required: [
          "placeId",
          "whyItWins",
          "fairnessNote",
          "bestTimeToGo",
          "tradeoff",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["headline", "topPickId", "comparisonNote", "meetupTip", "finalists"],
  additionalProperties: false,
};

interface TriageBatchResult {
  evaluations: Array<{
    placeId: string;
    matchScore: number;
    summary: string;
    themes: string[];
    pros: string[];
    caveats: string[];
    ctaLabel: string;
    taggedPhotos: Array<{
      photoId: string;
      themes: string[];
      visualNote: string;
    }>;
    taggedReviews: Array<{
      reviewId: string;
      themes: string[];
      quote: string;
      sentiment: "positive" | "mixed" | "negative";
    }>;
  }>;
}

export interface PipelineProgressEvent {
  type: "status" | "batch" | "synthesis" | "complete";
  message?: string;
  places?: AnalyzedPlace[];
  synthesis?: SynthesisSummary;
  budget?: BudgetSummary;
  mode?: "live-ember" | "preview-no-key";
}

export interface RunPipelineOptions {
  places: Place[];
  query: string;
  customThemes: string[];
  origins: OriginPin[];
  includeVision: boolean;
  useLocalCache: boolean;
  apiKeyOverride?: string;
  onProgress?: (event: PipelineProgressEvent) => void;
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

function mergeEvaluation(
  place: Place,
  ev: TriageBatchResult["evaluations"][number] | undefined
): AnalyzedPlace {
  if (!ev) {
    return {
      ...place,
      matchScore: 50,
      summary: `${place.name} in ${place.neighborhood} is inside your reachability zone.`,
      themes: ["Vibe"],
      pros: [`Rated ${place.rating.toFixed(1)} (${place.reviewCount} reviews)`],
      caveats: ["Limited structured review detail"],
      taggedPhotos: place.photos.map((p) => ({
        photoId: p.id,
        url: p.url,
        themes: ["Vibe"],
        visualNote: p.captionHint || `${place.category} atmosphere`,
      })),
      taggedReviews: place.reviews.slice(0, 2).map((r) => ({
        reviewId: r.id,
        author: r.author,
        rating: r.rating,
        themes: ["Vibe"],
        quote: r.text.slice(0, 120),
        sentiment: r.rating >= 4 ? "positive" : "mixed",
      })),
      ctaLabel: "View Route",
    };
  }

  const photoMap = new Map(place.photos.map((p) => [p.id, p]));
  const reviewMap = new Map(place.reviews.map((r) => [r.id, r]));

  const taggedPhotos = ev.taggedPhotos
    .map((tp) => {
      const orig = photoMap.get(tp.photoId);
      if (!orig) return null;
      return {
        photoId: tp.photoId,
        url: orig.url,
        themes: tp.themes.length > 0 ? tp.themes : ["Vibe"],
        visualNote: tp.visualNote,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  for (const p of place.photos) {
    if (!taggedPhotos.some((tp) => tp.photoId === p.id)) {
      taggedPhotos.push({
        photoId: p.id,
        url: p.url,
        themes:
          ev.themes.slice(0, 2).length > 0 ? ev.themes.slice(0, 2) : ["Vibe"],
        visualNote: p.captionHint || `${place.name} photo`,
      });
    }
  }

  const taggedReviews = ev.taggedReviews.map((tr) => {
    const orig = reviewMap.get(tr.reviewId);
    return {
      reviewId: tr.reviewId,
      author: orig?.author,
      rating: orig?.rating,
      themes: tr.themes.length > 0 ? tr.themes : ["Vibe"],
      quote: tr.quote,
      sentiment: tr.sentiment,
    };
  });

  return {
    ...place,
    matchScore: Math.max(0, Math.min(100, Math.round(ev.matchScore))),
    summary: ev.summary,
    themes: ev.themes.length > 0 ? ev.themes : ["Vibe"],
    pros: ev.pros.slice(0, 3),
    caveats: ev.caveats.slice(0, 2),
    ctaLabel: ev.ctaLabel || "Share Place",
    taggedPhotos,
    taggedReviews,
  };
}

function formatGroupTravelLine(place: Place, origins: OriginPin[]): string {
  const map = place.travelMinutesByOrigin;
  if (!map || origins.length === 0) return "";
  if (origins.length === 1) {
    const o = origins[0];
    const m = map[o.id];
    return typeof m === "number" ? `~${m} min from ${o.label}` : "";
  }
  const min = place.minTravelMinutes ?? 0;
  const max = place.maxTravelMinutes ?? 0;
  const spread = place.travelSpreadMinutes ?? max - min;
  return `${min}–${max} min across ${origins.length} people (${spread} min spread)`;
}

function runPreviewFallback(opts: RunPipelineOptions): {
  places: AnalyzedPlace[];
  synthesis: SynthesisSummary;
  calls: UsageRecord[];
} {
  const qTokens = opts.query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);

  const keywordThemes: Array<{ theme: string; words: string[] }> = [
    { theme: "Workability", words: ["wifi", "wi-fi", "outlet", "outlets", "laptop", "work", "study", "plug", "plugs", "desk"] },
    { theme: "Patio & Outdoor", words: ["patio", "outdoor", "garden", "parklet", "sunlit", "sunny", "backyard", "heated", "heater", "courtyard"] },
    { theme: "Low Noise", words: ["quiet", "calm", "peaceful", "conversation", "intimate", "mellow", "cozy", "low noise"] },
    { theme: "Food & Drink", words: ["coffee", "espresso", "pastry", "wine", "cocktail", "cocktails", "dinner", "brunch", "food", "bakery", "tacos", "pasta"] },
    { theme: "Date Night", words: ["date", "candlelit", "romantic", "intimate", "wine", "cozy", "cocktail"] },
    { theme: "Group Friendly", words: ["group", "large", "communal", "friends", "tables", "spacious", "lively"] },
    { theme: "Vibe", words: ["sunlit", "plants", "warm", "minimalist", "vibe", "aesthetic", "design", "view", "historic"] },
  ];

  const groupSize = opts.origins.length;

  const scored: AnalyzedPlace[] = opts.places.map((place) => {
    const corpus = [
      place.name,
      place.category,
      place.neighborhood,
      ...place.photos.map((p) => p.captionHint ?? ""),
      ...place.reviews.map((r) => r.text),
    ]
      .join(" ")
      .toLowerCase();

    let hits = 0;
    for (const tok of qTokens) {
      if (corpus.includes(tok)) hits += 1;
    }

    let penalty = 0;
    const lowQuery = opts.query.toLowerCase();
    if (
      (lowQuery.includes("laptop") ||
        lowQuery.includes("work") ||
        lowQuery.includes("outlet")) &&
      (corpus.includes("no wifi") ||
        corpus.includes("no wi-fi") ||
        corpus.includes("no laptops") ||
        corpus.includes("laptops are banned") ||
        corpus.includes("no outlets"))
    ) {
      penalty += 32;
    }
    if (
      lowQuery.includes("quiet") &&
      (corpus.includes("very loud") ||
        corpus.includes("super loud") ||
        corpus.includes("packed and noisy"))
    ) {
      penalty += 22;
    }

    const matchedThemes = new Set<string>(["Vibe"]);
    for (const kt of keywordThemes) {
      if (kt.words.some((w) => corpus.includes(w))) {
        matchedThemes.add(kt.theme);
      }
    }
    for (const ct of opts.customThemes) {
      const ctWords = ct
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2);
      if (ctWords.some((w) => corpus.includes(w))) {
        matchedThemes.add(ct);
      }
    }

    const spread = place.travelSpreadMinutes ?? 0;
    const fairnessBonus = groupSize > 1 ? Math.max(0, 8 - spread) : 0;

    const rawScore =
      52 +
      Math.min(34, hits * 7) +
      Math.round((place.rating - 4.0) * 14) +
      fairnessBonus -
      penalty;
    const matchScore = Math.max(24, Math.min(97, rawScore));

    const themeList = Array.from(matchedThemes).slice(0, 5);

    const taggedPhotos = place.photos.map((p) => {
      const hint = (p.captionHint || "").toLowerCase();
      const pThemes = themeList.filter((t) =>
        t
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .some((w) => w.length > 2 && hint.includes(w))
      );
      return {
        photoId: p.id,
        url: p.url,
        themes: pThemes.length > 0 ? pThemes : themeList.slice(0, 2),
        visualNote: p.captionHint || `${place.name} interior & seating`,
      };
    });

    const taggedReviews = place.reviews.map((r) => {
      const low = r.text.toLowerCase();
      const rThemes = themeList.filter((t) =>
        t
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .some((w) => w.length > 2 && low.includes(w))
      );
      const sentences = r.text.split(/(?<=[.!?])\s+/);
      const quote = sentences.slice(0, 2).join(" ").slice(0, 155);
      return {
        reviewId: r.id,
        author: r.author,
        rating: r.rating,
        themes: rThemes.length > 0 ? rThemes : themeList.slice(0, 2),
        quote,
        sentiment: (r.rating >= 4
          ? "positive"
          : r.rating === 3
            ? "mixed"
            : "negative") as "positive" | "mixed" | "negative",
      };
    });

    const travelSummary = formatGroupTravelLine(place, opts.origins);
    const pros = [
      `Strong ${themeList[0]} & ${themeList[1] ?? "atmosphere"} signals`,
      `${place.rating.toFixed(1)}★ across ${place.reviewCount.toLocaleString()} reviews`,
      ...(travelSummary ? [travelSummary] : []),
    ];

    const caveats = [
      penalty > 0
        ? "Review notes conflict with one of your constraints"
        : "Peak weekend hours can fill seating quickly",
    ];

    const ctaLabel =
      groupSize > 1
        ? "Invite group"
        : place.category === "cafe" || place.category === "coworking"
          ? "Plan work session"
          : place.category === "restaurant" || place.category === "bar"
            ? "Share spot"
            : "Share route";

    return {
      ...place,
      matchScore,
      summary: `${place.name} (${place.neighborhood}) matches your query on ${themeList
        .slice(0, 3)
        .join(", ")
        .toLowerCase()} inside your travel boundary.`,
      themes: themeList,
      pros,
      caveats,
      taggedPhotos,
      taggedReviews,
      ctaLabel,
    };
  });

  scored.sort((a, b) => b.matchScore - a.matchScore);
  const top4 = scored.slice(0, 4);

  const finalists = top4.map((p, idx) => {
    const fairness = formatGroupTravelLine(p, opts.origins) || undefined;
    const dd = {
      whyItWins:
        idx === 0
          ? `Highest overall alignment (${p.matchScore}%) with strong review & photo evidence for your criteria.`
          : `Strong runner-up (${p.matchScore}%) with standout ${p.themes
              .slice(0, 2)
              .join(" & ")}.`,
      fairnessNote: fairness,
      bestTimeToGo:
        p.category === "cafe"
          ? "Weekday mornings before 9:30 AM or mid-afternoon"
          : "Early evening (5:30–7:00 PM) for easiest seating",
      tradeoff: p.caveats[0] || "Can get busy during peak neighborhood hours",
    };
    p.deepDive = dd;
    return { placeId: p.id, ...dd };
  });

  const batches = chunkArray(opts.places, BATCH_SIZE);
  const calls: UsageRecord[] = batches.map((b, i) => {
    const promptTokens = 1750 + b.length * (opts.includeVision ? 680 : 320);
    const cachedTokens = i === 0 ? 0 : 1680;
    const completionTokens = b.length * 165;
    const { costUsd, under200kTier } = calculateEmberCostUsd({
      promptTokens,
      cachedTokens,
      completionTokens,
    });
    return {
      callId: `preview-triage-${i + 1}`,
      stage: "triage",
      effort: "minimal",
      batchSize: b.length,
      imagesSent: opts.includeVision ? b.length : 0,
      promptTokens,
      cachedTokens,
      completionTokens,
      reasoningTokens: 0,
      costUsd,
      naiveHighCostUsd: estimateNaiveHighCostUsd({
        promptTokens,
        completionTokens,
        batchSize: b.length,
        effort: "minimal",
      }),
      latencyMs: 90,
      fromLocalCache: true,
      under200kTier,
      timestamp: new Date().toISOString(),
    };
  });

  if (top4.length > 0) {
    const promptTokens = 1450 + top4.length * 260;
    const completionTokens = 480;
    const { costUsd, under200kTier } = calculateEmberCostUsd({
      promptTokens,
      cachedTokens: 0,
      completionTokens,
    });
    calls.push({
      callId: "preview-synthesis",
      stage: "synthesis",
      effort: "medium",
      batchSize: top4.length,
      imagesSent: 0,
      promptTokens,
      cachedTokens: 0,
      completionTokens,
      reasoningTokens: 190,
      costUsd,
      naiveHighCostUsd: estimateNaiveHighCostUsd({
        promptTokens,
        completionTokens,
        batchSize: top4.length,
        effort: "medium",
      }),
      latencyMs: 120,
      fromLocalCache: true,
      under200kTier,
      timestamp: new Date().toISOString(),
    });
  }

  const top = top4[0];
  const synthesis: SynthesisSummary = {
    headline: top
      ? `${top.name} leads ${scored.length} reachable venues (${top.matchScore}%)`
      : "No venues matched in this zone",
    topPickId: top?.id ?? "",
    comparisonNote: top
      ? `${top.name} in ${top.neighborhood} balances your criteria best inside the active travel boundary.`
      : "Try widening your travel time or switching travel mode.",
    meetupTip:
      groupSize > 1 && top ? formatGroupTravelLine(top, opts.origins) : undefined,
    finalists,
  };

  return { places: scored, synthesis, calls };
}

async function runTriageBatch(
  batch: Place[],
  opts: RunPipelineOptions
): Promise<{ analyzed: AnalyzedPlace[]; usage: UsageRecord }> {
  const userTextHeader = JSON.stringify(
    {
      userQuery: opts.query,
      customThemes: opts.customThemes,
      groupSize: opts.origins.length,
      travelLegend: "travel=[min,max,avg,spread] estimated minutes across group",
      origins: opts.origins.map((o) => ({
        id: o.id,
        ...(o.name?.trim() ? { name: o.name.trim() } : {}),
        label: o.label,
        mode: o.mode,
        maxMinutes: o.minutes,
      })),
      places: batch.map((p) => ({
        placeId: p.id,
        name: p.name,
        neighborhood: p.neighborhood,
        category: p.category,
        priceLevel: "$".repeat(p.priceLevel),
        rating: p.rating,
        reviewCount: p.reviewCount,
        hours: p.hours,
        travel:
          p.minTravelMinutes != null
            ? [
                p.minTravelMinutes,
                p.maxTravelMinutes ?? p.minTravelMinutes,
                p.avgTravelMinutes ?? p.minTravelMinutes,
                p.travelSpreadMinutes ?? 0,
              ]
            : null,
        photos: p.photos.map((ph) => ({
          photoId: ph.id,
          captionHint: ph.captionHint ?? "",
        })),
        reviews: p.reviews.map((r) => ({
          reviewId: r.id,
          rating: r.rating,
          text: r.text,
        })),
      })),
    },
    null,
    0
  );

  let userContent:
    | string
    | Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      > = `Evaluate every place in this JSON payload strictly per the rubric:\n${userTextHeader}`;
  let imagesSent = 0;

  if (opts.includeVision) {
    const parts: Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    > = [
      {
        type: "text",
        text: `Evaluate every place in this JSON payload strictly per the rubric. Attached venue photos follow immediately with their placeId and photoId labels:\n${userTextHeader}`,
      },
    ];

    const fetched = await Promise.all(
      batch.map(async (p) => {
        const primary = p.photos[0];
        if (!primary) return null;
        const dataUrl = await fetchImageAsDataUrl(primary.url);
        if (!dataUrl) return null;
        return { placeId: p.id, photoId: primary.id, dataUrl };
      })
    );

    for (const img of fetched) {
      if (!img) continue;
      parts.push({
        type: "text",
        text: `Photo for placeId=${img.placeId}, photoId=${img.photoId}:`,
      });
      parts.push({
        type: "image_url",
        image_url: { url: img.dataUrl },
      });
      imagesSent += 1;
    }

    if (imagesSent > 0) {
      userContent = parts;
    }
  }

  const { data, usage } = await callMuseEmberJson<TriageBatchResult>({
    stage: "triage",
    developerPrompt: PLACE_TRIAGE_RUBRIC,
    userContent,
    cacheKey: TRIAGE_CACHE_KEY,
    effort: "minimal",
    schemaName: "ember_place_triage_batch",
    jsonSchema: TRIAGE_RESPONSE_SCHEMA,
    batchSize: batch.length,
    imagesSent,
    useLocalCache: opts.useLocalCache,
    apiKeyOverride: opts.apiKeyOverride,
  });

  const evalMap = new Map((data.evaluations ?? []).map((e) => [e.placeId, e]));
  const analyzed = batch.map((p) => mergeEvaluation(p, evalMap.get(p.id)));
  return { analyzed, usage };
}

export async function runEmberPlacePipeline(opts: RunPipelineOptions): Promise<{
  places: AnalyzedPlace[];
  synthesis: SynthesisSummary;
  budget: BudgetSummary;
  mode: "live-ember" | "preview-no-key";
}> {
  const { hasKey } = getMetaApiConfig(opts.apiKeyOverride);

  // Cost guard: cap candidate list to highest-signal 25 places (query relevance + rating)
  const qWords = opts.query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
  const preScore = (p: Place) => {
    const base = p.rating * Math.log10(p.reviewCount + 10);
    if (qWords.length === 0) return base;
    const text = [
      p.name,
      p.category,
      p.neighborhood,
      ...p.photos.map((ph) => ph.captionHint ?? ""),
      ...p.reviews.map((r) => r.text),
    ]
      .join(" ")
      .toLowerCase();
    let hits = 0;
    for (const w of qWords) {
      if (text.includes(w)) hits += 1;
    }
    return base + hits * 1.4;
  };
  const cappedPlaces =
    opts.places.length > MAX_PLACES_TO_ANALYZE
      ? [...opts.places]
          .sort((a, b) => preScore(b) - preScore(a))
          .slice(0, MAX_PLACES_TO_ANALYZE)
      : opts.places;

  const effectiveOpts = { ...opts, places: cappedPlaces };

  if (cappedPlaces.length === 0) {
    const ledger = await readLedger();
    const emptySynthesis: SynthesisSummary = {
      headline: "No venues found inside this reachability zone",
      topPickId: "",
      comparisonNote:
        "Try increasing travel time or switching travel mode.",
      finalists: [],
    };
    const budget = buildBudgetSummary([], ledger.cumulativeSpendUsd);
    const mode = hasKey ? "live-ember" : "preview-no-key";
    opts.onProgress?.({
      type: "complete",
      places: [],
      synthesis: emptySynthesis,
      budget,
      mode,
    });
    return {
      places: [],
      synthesis: emptySynthesis,
      budget,
      mode,
    };
  }

  if (!hasKey) {
    opts.onProgress?.({
      type: "status",
      message: "Ranking reachable venues…",
    });
    const preview = runPreviewFallback(effectiveOpts);
    const ledger = await readLedger();
    const budget = buildBudgetSummary(preview.calls, ledger.cumulativeSpendUsd);
    opts.onProgress?.({
      type: "complete",
      places: preview.places,
      synthesis: preview.synthesis,
      budget,
      mode: "preview-no-key",
    });
    return {
      places: preview.places,
      synthesis: preview.synthesis,
      budget,
      mode: "preview-no-key",
    };
  }

  const batches = chunkArray(cappedPlaces, BATCH_SIZE);
  const allAnalyzed: AnalyzedPlace[] = [];
  const allCalls: UsageRecord[] = [];

  opts.onProgress?.({
    type: "status",
    message: `Ranking ${cappedPlaces.length} reachable places…`,
  });

  // Prime prompt cache on Batch 1 so Batches 2..N hit warm cache ($0.004/1M)
  const firstResult = await runTriageBatch(batches[0], effectiveOpts);
  allAnalyzed.push(...firstResult.analyzed);
  allCalls.push(firstResult.usage);

  let ledger = await readLedger();
  opts.onProgress?.({
    type: "batch",
    message: `Ranked ${allAnalyzed.length} of ${cappedPlaces.length} places…`,
    places: [...allAnalyzed].sort((a, b) => b.matchScore - a.matchScore),
    budget: buildBudgetSummary(allCalls, ledger.cumulativeSpendUsd),
  });

  if (batches.length > 1) {
    const restPromises = batches.slice(1).map(async (batch) => {
      const res = await runTriageBatch(batch, effectiveOpts);
      allAnalyzed.push(...res.analyzed);
      allCalls.push(res.usage);
      const latestLedger = await readLedger();
      opts.onProgress?.({
        type: "batch",
        message: `Ranked ${allAnalyzed.length} of ${cappedPlaces.length} places…`,
        places: [...allAnalyzed].sort((a, b) => b.matchScore - a.matchScore),
        budget: buildBudgetSummary(allCalls, latestLedger.cumulativeSpendUsd),
      });
      return res;
    });
    await Promise.all(restPromises);
  }

  allAnalyzed.sort((a, b) => b.matchScore - a.matchScore);
  const finalistsInput = allAnalyzed.slice(0, 4);

  opts.onProgress?.({
    type: "status",
    message: "Comparing top finalists…",
  });

  const originIds = opts.origins.map((o) => o.id);
  const synthesisPrompt = JSON.stringify({
    userQuery: opts.query,
    customThemes: opts.customThemes,
    originIds,
    origins: opts.origins.map((o) => ({
      id: o.id,
      ...(o.name?.trim() ? { name: o.name.trim() } : {}),
      label: o.label,
      mode: o.mode,
      maxMinutes: o.minutes,
    })),
    totalReachableVenues: allAnalyzed.length,
    finalists: finalistsInput.map((p) => ({
      placeId: p.id,
      name: p.name,
      neighborhood: p.neighborhood,
      category: p.category,
      priceLevel: "$".repeat(p.priceLevel),
      rating: p.rating,
      hours: p.hours,
      minutes: originIds.map((id) => p.travelMinutesByOrigin?.[id] ?? null),
      spread: p.travelSpreadMinutes ?? 0,
      matchScore: p.matchScore,
      summary: p.summary,
      themes: p.themes,
      pros: p.pros,
      caveats: p.caveats,
      topQuotes: p.taggedReviews.slice(0, 3).map((r) => r.quote),
    })),
  });

  const { data: synthesis, usage: synthUsage } =
    await callMuseEmberJson<SynthesisSummary>({
      stage: "synthesis",
      developerPrompt: FINALIST_SYNTHESIS_RUBRIC,
      userContent: `Synthesize the final decision for these top candidates:\n${synthesisPrompt}`,
      cacheKey: SYNTHESIS_CACHE_KEY,
      effort: "medium",
      schemaName: "ember_finalist_synthesis",
      jsonSchema: SYNTHESIS_RESPONSE_SCHEMA,
      batchSize: finalistsInput.length,
      imagesSent: 0,
      useLocalCache: opts.useLocalCache,
      apiKeyOverride: opts.apiKeyOverride,
    });

  allCalls.push(synthUsage);

  const deepMap = new Map(
    (synthesis.finalists ?? []).map((f) => [f.placeId, f])
  );
  for (const p of allAnalyzed) {
    const dd = deepMap.get(p.id);
    if (dd) {
      p.deepDive = {
        whyItWins: dd.whyItWins,
        fairnessNote: dd.fairnessNote || undefined,
        bestTimeToGo: dd.bestTimeToGo,
        tradeoff: dd.tradeoff,
      };
    }
  }

  ledger = await readLedger();
  const budget = buildBudgetSummary(allCalls, ledger.cumulativeSpendUsd);

  opts.onProgress?.({
    type: "complete",
    places: allAnalyzed,
    synthesis,
    budget,
    mode: "live-ember",
  });

  return {
    places: allAnalyzed,
    synthesis,
    budget,
    mode: "live-ember",
  };
}
