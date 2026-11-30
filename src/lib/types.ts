import type { Feature, MultiPolygon, Polygon } from "geojson";

export type TravelMode = "pedestrian" | "bicycle" | "auto";

export type DataSourceMode = "sf-curated" | "osm-live" | "google-live";

export interface OriginPin {
  id: "A" | "B";
  label: string;
  lat: number;
  lng: number;
  mode: TravelMode;
  minutes: number;
  reverse?: boolean;
}

export interface PlacePhoto {
  id: string;
  url: string;
  captionHint?: string;
}

export interface PlaceReview {
  id: string;
  author: string;
  rating: number;
  date: string;
  text: string;
}

export interface Place {
  id: string;
  name: string;
  neighborhood: string;
  category: "cafe" | "restaurant" | "bar" | "park" | "coworking" | "bakery";
  address: string;
  lat: number;
  lng: number;
  priceLevel: 1 | 2 | 3 | 4;
  rating: number;
  reviewCount: number;
  hours: string;
  source: "sf-curated" | "osm" | "google";
  photos: PlacePhoto[];
  reviews: PlaceReview[];
  website?: string;
  travelMinutesA?: number;
  travelMinutesB?: number;
}

export interface TaggedPhoto {
  photoId: string;
  url: string;
  themes: string[];
  visualNote: string;
}

export interface TaggedReview {
  reviewId: string;
  author?: string;
  rating?: number;
  themes: string[];
  quote: string;
  sentiment: "positive" | "mixed" | "negative";
}

export interface DeepDiveVerdict {
  whyItWins: string;
  fairnessNote?: string;
  bestTimeToGo: string;
  tradeoff: string;
}

export interface AnalyzedPlace extends Place {
  matchScore: number;
  summary: string;
  themes: string[];
  pros: string[];
  caveats: string[];
  taggedPhotos: TaggedPhoto[];
  taggedReviews: TaggedReview[];
  ctaLabel: string;
  deepDive?: DeepDiveVerdict;
}

export type ReasoningEffort = "minimal" | "low" | "medium" | "high";

export interface UsageRecord {
  callId: string;
  stage: "triage" | "synthesis";
  effort: ReasoningEffort;
  batchSize: number;
  imagesSent: number;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  costUsd: number;
  naiveHighCostUsd: number;
  latencyMs: number;
  fromLocalCache: boolean;
  under200kTier: boolean;
  timestamp: string;
}

export interface BudgetSummary {
  runCostUsd: number;
  runLiveCostUsd: number;
  runNaiveCostUsd: number;
  runSavingsPct: number;
  runPromptTokens: number;
  runCachedTokens: number;
  runCompletionTokens: number;
  runReasoningTokens: number;
  cacheHitPct: number;
  cumulativeSpendUsd: number;
  budgetCapUsd: number;
  estimatedRunsRemaining: number;
  calls: UsageRecord[];
}

export type IsochronePolygon = Feature<Polygon | MultiPolygon>;

export interface IsochroneResponse {
  polygonA: IsochronePolygon;
  polygonB: IsochronePolygon | null;
  activeZone: IsochronePolygon;
  hasOverlap: boolean;
  provider: "valhalla" | "fallback";
  bbox: [number, number, number, number];
}

export interface PresetScenario {
  id: string;
  title: string;
  subtitle: string;
  query: string;
  customThemes: string[];
  originA: OriginPin;
  originB: OriginPin | null;
  includeVision: boolean;
}

export interface SynthesisSummary {
  headline: string;
  topPickId: string;
  comparisonNote: string;
  meetupTip?: string;
  finalists: Array<{
    placeId: string;
    whyItWins: string;
    fairnessNote?: string;
    bestTimeToGo: string;
    tradeoff: string;
  }>;
}
