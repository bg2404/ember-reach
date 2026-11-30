import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import type { UsageRecord } from "@/lib/types";

const CACHE_DIR = path.join(process.cwd(), ".ember-cache");
const RESPONSES_DIR = path.join(CACHE_DIR, "responses");
const LEDGER_PATH = path.join(CACHE_DIR, "ledger.json");

interface LedgerFile {
  cumulativeSpendUsd: number;
  totalCalls: number;
  totalPromptTokens: number;
  totalCachedTokens: number;
  totalCompletionTokens: number;
  updatedAt: string;
}

interface CachedPayload<T> {
  key: string;
  createdAt: string;
  data: T;
  usage: UsageRecord;
}

const memoryResponseCache = new Map<string, CachedPayload<unknown>>();
let memoryLedger: LedgerFile = {
  cumulativeSpendUsd: 0,
  totalCalls: 0,
  totalPromptTokens: 0,
  totalCachedTokens: 0,
  totalCompletionTokens: 0,
  updatedAt: new Date().toISOString(),
};

export function hashRequestPayload(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 32);
}

export async function readCachedResponse<T>(
  key: string
): Promise<CachedPayload<T> | null> {
  const inMem = memoryResponseCache.get(key) as CachedPayload<T> | undefined;
  if (inMem) return inMem;

  try {
    const filePath = path.join(RESPONSES_DIR, `${key}.json`);
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as CachedPayload<T>;
    memoryResponseCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export async function writeCachedResponse<T>(
  key: string,
  data: T,
  usage: UsageRecord
): Promise<void> {
  const entry: CachedPayload<T> = {
    key,
    createdAt: new Date().toISOString(),
    data,
    usage,
  };
  memoryResponseCache.set(key, entry);

  try {
    await mkdir(RESPONSES_DIR, { recursive: true });
    await writeFile(
      path.join(RESPONSES_DIR, `${key}.json`),
      JSON.stringify(entry, null, 2),
      "utf8"
    );
  } catch {
    // Read-only filesystem (e.g. serverless) — memory cache still works
  }
}

export async function readLedger(): Promise<LedgerFile> {
  try {
    const raw = await readFile(LEDGER_PATH, "utf8");
    const parsed = JSON.parse(raw) as LedgerFile;
    memoryLedger = parsed;
    return parsed;
  } catch {
    return memoryLedger;
  }
}

export async function recordLiveUsage(usage: UsageRecord): Promise<LedgerFile> {
  const current = await readLedger();
  const next: LedgerFile = {
    cumulativeSpendUsd: current.cumulativeSpendUsd + usage.costUsd,
    totalCalls: current.totalCalls + 1,
    totalPromptTokens: current.totalPromptTokens + usage.promptTokens,
    totalCachedTokens: current.totalCachedTokens + usage.cachedTokens,
    totalCompletionTokens: current.totalCompletionTokens + usage.completionTokens,
    updatedAt: new Date().toISOString(),
  };
  memoryLedger = next;

  try {
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(LEDGER_PATH, JSON.stringify(next, null, 2), "utf8");
  } catch {
    // Ignore on read-only serverless runtime
  }
  return next;
}
