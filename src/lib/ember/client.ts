import OpenAI from "openai";
import type { ReasoningEffort, UsageRecord } from "@/lib/types";
import {
  EMBER_PRICING,
  calculateEmberCostUsd,
  estimateNaiveHighCostUsd,
} from "@/lib/ember/pricing";
import {
  hashRequestPayload,
  readCachedResponse,
  readLedger,
  recordLiveUsage,
  writeCachedResponse,
} from "@/lib/ember/cache";

const PHOTO_NAME_RE = /^places\/[A-Za-z0-9_-]{4,128}\/photos\/[A-Za-z0-9_-]{4,512}$/;
const ALLOWED_IMAGE_HOSTS = new Set(["images.unsplash.com"]);
const MAX_IMAGE_BYTES = 400_000;

export const DEFAULT_MODEL_API_BASE = "https://api.meta.ai/v1";
export const DEFAULT_EMBER_MODEL = "muse-ember-1.0";

export function getMetaApiConfig(overrideKey?: string) {
  const apiKey = (overrideKey?.trim() || process.env.MODEL_API_KEY || "").trim();
  const baseURL = (process.env.MODEL_API_BASE || DEFAULT_MODEL_API_BASE).trim();
  const model = (process.env.EMBER_MODEL || DEFAULT_EMBER_MODEL).trim();
  return { apiKey, baseURL, model, hasKey: apiKey.length > 0 };
}

export interface EmberJsonCallOptions {
  stage: "plan" | "triage" | "synthesis";
  developerPrompt: string;
  userContent:
    | string
    | Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      >;
  cacheKey: string;
  effort: ReasoningEffort;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  batchSize: number;
  imagesSent: number;
  useLocalCache: boolean;
  apiKeyOverride?: string;
}

export async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    let targetUrl: string | null = null;

    if (url.startsWith("/api/place-photo?name=")) {
      const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
      if (!googleKey) return null;
      const photoName = decodeURIComponent(
        url.slice("/api/place-photo?name=".length)
      );
      if (!PHOTO_NAME_RE.test(photoName)) return null;
      targetUrl = `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=512&key=${encodeURIComponent(
        googleKey
      )}`;
    } else {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url);
      } catch {
        return null;
      }
      if (
        parsedUrl.protocol !== "https:" ||
        !ALLOWED_IMAGE_HOSTS.has(parsedUrl.hostname)
      ) {
        return null;
      }
      targetUrl = parsedUrl.toString();
    }

    const res = await fetch(targetUrl, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "EmberReach/1.0" },
    });
    if (!res.ok) return null;

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!contentType.startsWith("image/")) return null;

    const declaredLen = Number(res.headers.get("content-length") ?? 0);
    if (declaredLen > MAX_IMAGE_BYTES) return null;

    const reader = res.body?.getReader();
    if (!reader) return null;

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) {
          await reader.cancel().catch(() => {});
          return null;
        }
        chunks.push(value);
      }
    }

    const buf = Buffer.concat(chunks, total);
    return `data:${contentType.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function callMuseEmberJson<T>(
  opts: EmberJsonCallOptions
): Promise<{ data: T; usage: UsageRecord }> {
  const isCallerOverride = Boolean(opts.apiKeyOverride?.trim());
  const { apiKey, baseURL, model } = getMetaApiConfig(opts.apiKeyOverride);
  if (!apiKey) {
    throw new Error("MODEL_API_KEY is not configured");
  }

  const localKey = hashRequestPayload({
    model,
    stage: opts.stage,
    effort: opts.effort,
    schemaName: opts.schemaName,
    developerPrompt: opts.developerPrompt,
    userContent: opts.userContent,
  });

  if (opts.useLocalCache) {
    const hit = await readCachedResponse<T>(localKey);
    if (hit) {
      return {
        data: hit.data,
        usage: {
          ...hit.usage,
          callId: `${opts.stage}-cached-${localKey.slice(0, 8)}`,
          fromLocalCache: true,
          latencyMs: 12,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  // Enforce hard $10 hackathon budget cap on deployment key before billing
  if (!isCallerOverride) {
    const ledger = await readLedger();
    if (ledger.cumulativeSpendUsd >= EMBER_PRICING.HACKATHON_BUDGET_CAP_USD) {
      throw new Error(
        `Deployment Muse Ember $${EMBER_PRICING.HACKATHON_BUDGET_CAP_USD.toFixed(2)} budget cap reached`
      );
    }
  }

  const client = new OpenAI({
    baseURL,
    apiKey,
    timeout: 45_000,
    maxRetries: 2,
  });

  const startedAt = Date.now();

  const requestBody: Record<string, unknown> = {
    model,
    messages: [
      { role: "developer", content: opts.developerPrompt },
      { role: "user", content: opts.userContent },
    ],
    reasoning_effort: opts.effort,
    prompt_cache_key: opts.cacheKey,
    response_format: {
      type: "json_schema",
      json_schema: {
        name: opts.schemaName,
        strict: true,
        schema: opts.jsonSchema,
      },
    },
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const response = await (client.chat.completions.create as any)(requestBody);
  const latencyMs = Date.now() - startedAt;

  // Record billed usage BEFORE parsing JSON so malformed model output is still accounted for
  const rawUsage = response?.usage ?? {};
  const promptTokens = Number(rawUsage.prompt_tokens ?? 0);
  const cachedTokens = Number(
    rawUsage.prompt_tokens_details?.cached_tokens ?? 0
  );
  const completionTokens = Number(rawUsage.completion_tokens ?? 0);
  const reasoningTokens = Number(
    rawUsage.completion_tokens_details?.reasoning_tokens ?? 0
  );

  const { costUsd, under200kTier } = calculateEmberCostUsd({
    promptTokens,
    cachedTokens,
    completionTokens,
  });

  const naiveHighCostUsd = estimateNaiveHighCostUsd({
    promptTokens,
    completionTokens,
    batchSize: opts.batchSize,
    effort: opts.effort,
  });

  const usage: UsageRecord = {
    callId: `${opts.stage}-${localKey.slice(0, 8)}-${startedAt.toString(36)}`,
    stage: opts.stage,
    effort: opts.effort,
    batchSize: opts.batchSize,
    imagesSent: opts.imagesSent,
    promptTokens,
    cachedTokens,
    completionTokens,
    reasoningTokens,
    costUsd,
    naiveHighCostUsd,
    latencyMs,
    fromLocalCache: false,
    under200kTier,
    timestamp: new Date().toISOString(),
  };

  if (!isCallerOverride) {
    await recordLiveUsage(usage);
  }

  const rawText: string = response?.choices?.[0]?.message?.content ?? "";
  let parsed: T;
  try {
    parsed = JSON.parse(rawText) as T;
  } catch {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    parsed = JSON.parse(cleaned) as T;
  }

  if (opts.useLocalCache) {
    await writeCachedResponse(localKey, parsed, usage);
  }

  return { data: parsed, usage };
}
