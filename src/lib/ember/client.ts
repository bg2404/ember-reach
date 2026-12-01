import OpenAI from "openai";
import type { ReasoningEffort, UsageRecord } from "@/lib/types";
import {
  calculateEmberCostUsd,
  estimateNaiveHighCostUsd,
} from "@/lib/ember/pricing";
import {
  hashRequestPayload,
  readCachedResponse,
  recordLiveUsage,
  writeCachedResponse,
} from "@/lib/ember/cache";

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
  try {
    let targetUrl = url;
    if (url.startsWith("/api/place-photo?name=")) {
      const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
      if (!googleKey) return null;
      const photoName = decodeURIComponent(
        url.slice("/api/place-photo?name=".length)
      );
      targetUrl = `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=512&key=${encodeURIComponent(
        googleKey
      )}`;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(targetUrl, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "EmberReach-Hackathon/1.0" },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "image/jpeg";
    const buf = Buffer.from(await res.arrayBuffer());
    // Skip unexpectedly huge images (> 400 KB) to keep vision tokens low
    if (buf.byteLength > 400_000) return null;
    return `data:${contentType};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function callMuseEmberJson<T>(
  opts: EmberJsonCallOptions
): Promise<{ data: T; usage: UsageRecord }> {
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

  const client = new OpenAI({
    baseURL,
    apiKey,
    timeout: 45_000,
    maxRetries: 2,
  });

  const startedAt = Date.now();

  // Meta Model API accepts prompt_cache_key and reasoning_effort on chat completions
  // (per meta-models/meta-model-cookbook 05_prompt_caching & 06_reasoning_tokens)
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

  const rawText: string = response?.choices?.[0]?.message?.content ?? "";
  let parsed: T;
  try {
    parsed = JSON.parse(rawText) as T;
  } catch {
    // Strip accidental markdown fences if any
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    parsed = JSON.parse(cleaned) as T;
  }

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
    callId: `${opts.stage}-${localKey.slice(0, 8)}`,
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

  await recordLiveUsage(usage);
  await writeCachedResponse(localKey, parsed, usage);

  return { data: parsed, usage };
}
