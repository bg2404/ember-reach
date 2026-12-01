import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import os from "os";
import path from "path";
import type { UsageRecord } from "@/lib/types";

const CACHE_DIR =
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
    ? path.join(os.tmpdir(), "ember-cache")
    : path.join(process.cwd(), ".ember-cache");
const RESPONSES_DIR = path.join(CACHE_DIR, "responses");
const LEDGER_PATH = path.join(CACHE_DIR, "ledger.json");
const MAX_MEM_CACHE_ENTRIES = 250;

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
let ledgerWriteChain: Promise<LedgerFile> = Promise.resolve(memoryLedger);

function setBoundedCache(key: string, entry: CachedPayload<unknown>) {
  if (memoryResponseCache.has(key)) {
    memoryResponseCache.delete(key);
  } else if (memoryResponseCache.size >= MAX_MEM_CACHE_ENTRIES) {
    const oldest = memoryResponseCache.keys().next().value;
    if (oldest) memoryResponseCache.delete(oldest);
  }
  memoryResponseCache.set(key, entry);
}

export function hashRequestPayload(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 32);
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
    setBoundedCache(key, parsed);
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
  setBoundedCache(key, entry);

  try {
    await mkdir(RESPONSES_DIR, { recursive: true });
    await writeFile(
      path.join(RESPONSES_DIR, `${key}.json`),
      JSON.stringify(entry, null, 2),
      "utf8"
    );
  } catch {
    // Read-only filesystem — bounded memory cache still works
  }
}

export async function readLedger(): Promise<LedgerFile> {
  try {
    const raw = await readFile(LEDGER_PATH, "utf8");
    const parsed = JSON.parse(raw) as LedgerFile;
    if (
      typeof parsed.cumulativeSpendUsd === "number" &&
      Number.isFinite(parsed.cumulativeSpendUsd)
    ) {
      memoryLedger = parsed;
      return parsed;
    }
    return memoryLedger;
  } catch {
    return memoryLedger;
  }
}

/**
 * Serialized ledger update so parallel Stage-2 batches never clobber each
 * other's spend writes.
 */
export function recordLiveUsage(usage: UsageRecord): Promise<LedgerFile> {
  const task = ledgerWriteChain.then(async () => {
    const current = await readLedger();
    const next: LedgerFile = {
      cumulativeSpendUsd: current.cumulativeSpendUsd + usage.costUsd,
      totalCalls: current.totalCalls + 1,
      totalPromptTokens: current.totalPromptTokens + usage.promptTokens,
      totalCachedTokens: current.totalCachedTokens + usage.cachedTokens,
      totalCompletionTokens:
        current.totalCompletionTokens + usage.completionTokens,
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
  });
  ledgerWriteChain = task.catch(() => memoryLedger);
  return task;
}
