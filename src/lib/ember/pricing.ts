import type { BudgetSummary, ReasoningEffort, UsageRecord } from "@/lib/types";

/**
 * Official Meta Model API pricing for muse-ember-1.0 (USD per 1M tokens).
 * Pricing cliff at 200,000 prompt tokens: >200K costs 3x across all rates.
 */
export const EMBER_PRICING = {
  STANDARD_MAX_PROMPT_TOKENS: 200_000,
  HACKATHON_BUDGET_CAP_USD: 10.0,
  STANDARD: {
    INPUT_PER_M: 0.1,
    CACHED_INPUT_PER_M: 0.004,
    OUTPUT_PER_M: 0.5,
  },
  LONG_CONTEXT: {
    INPUT_PER_M: 0.3,
    CACHED_INPUT_PER_M: 0.012,
    OUTPUT_PER_M: 1.5,
  },
} as const;

export interface CostInput {
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
}

export function calculateEmberCostUsd({
  promptTokens,
  cachedTokens,
  completionTokens,
}: CostInput): { costUsd: number; under200kTier: boolean } {
  const safePrompt = Math.max(0, promptTokens);
  const safeCached = Math.min(safePrompt, Math.max(0, cachedTokens));
  const uncachedPrompt = safePrompt - safeCached;
  const safeCompletion = Math.max(0, completionTokens);

  const under200kTier = safePrompt <= EMBER_PRICING.STANDARD_MAX_PROMPT_TOKENS;
  const tier = under200kTier ? EMBER_PRICING.STANDARD : EMBER_PRICING.LONG_CONTEXT;

  const costUsd =
    (uncachedPrompt * tier.INPUT_PER_M +
      safeCached * tier.CACHED_INPUT_PER_M +
      safeCompletion * tier.OUTPUT_PER_M) /
    1_000_000;

  return { costUsd, under200kTier };
}

/**
 * Estimates what the same batch would cost under a naive unbatched, uncached,
 * default/high-reasoning strategy (per Meta's cookbook observation that default
 * reasoning uses ~8-10x more output/reasoning tokens than minimal effort, and
 * uncached per-place calls resend the rubric prefix every time).
 */
export function estimateNaiveHighCostUsd(params: {
  promptTokens: number;
  completionTokens: number;
  batchSize: number;
  effort: ReasoningEffort;
  rubricTokensEstimate?: number;
}): number {
  const n = Math.max(1, params.batchSize);
  const rubricTokens = params.rubricTokensEstimate ?? 1800;
  const perItemTokens = Math.max(200, Math.round((params.promptTokens - rubricTokens) / n));
  const perCallPromptTokens = rubricTokens + perItemTokens;

  const reasoningMultiplier =
    params.effort === "minimal" ? 8.5 : params.effort === "low" ? 4.0 : params.effort === "medium" ? 1.8 : 1.0;
  const perCallCompletionTokens = Math.round((params.completionTokens / n) * reasoningMultiplier);

  // Price each naive unbatched call individually so it never falsely triggers the >200K 3x cliff
  const perCallCost = calculateEmberCostUsd({
    promptTokens: perCallPromptTokens,
    cachedTokens: 0,
    completionTokens: perCallCompletionTokens,
  }).costUsd;

  return perCallCost * n;
}

export function buildBudgetSummary(
  calls: UsageRecord[],
  cumulativeSpendUsd: number
): BudgetSummary {
  const runCostUsd = calls.reduce((sum, c) => sum + c.costUsd, 0);
  const runLiveCostUsd = calls
    .filter((c) => !c.fromLocalCache)
    .reduce((sum, c) => sum + c.costUsd, 0);
  const runNaiveCostUsd = calls.reduce((sum, c) => sum + c.naiveHighCostUsd, 0);
  const runPromptTokens = calls.reduce((sum, c) => sum + c.promptTokens, 0);
  const runCachedTokens = calls.reduce((sum, c) => sum + c.cachedTokens, 0);
  const runCompletionTokens = calls.reduce((sum, c) => sum + c.completionTokens, 0);
  const runReasoningTokens = calls.reduce((sum, c) => sum + c.reasoningTokens, 0);

  const cacheHitPct =
    runPromptTokens > 0 ? Math.round((runCachedTokens / runPromptTokens) * 1000) / 10 : 0;
  const runSavingsPct =
    runNaiveCostUsd > 0
      ? Math.max(0, Math.round(((runNaiveCostUsd - runCostUsd) / runNaiveCostUsd) * 1000) / 10)
      : 0;

  const remainingUsd = Math.max(0, EMBER_PRICING.HACKATHON_BUDGET_CAP_USD - cumulativeSpendUsd);
  const effectiveRunCost = Math.max(runCostUsd, 0.0001);
  const estimatedRunsRemaining =
    remainingUsd <= 0
      ? 0
      : runCostUsd > 0
        ? Math.floor(remainingUsd / effectiveRunCost)
        : Math.floor(remainingUsd / 0.004);

  return {
    runCostUsd,
    runLiveCostUsd,
    runNaiveCostUsd,
    runSavingsPct,
    runPromptTokens,
    runCachedTokens,
    runCompletionTokens,
    runReasoningTokens,
    cacheHitPct,
    cumulativeSpendUsd,
    budgetCapUsd: EMBER_PRICING.HACKATHON_BUDGET_CAP_USD,
    estimatedRunsRemaining,
    calls,
  };
}

export function formatUsd(amount: number): string {
  if (amount === 0) return "$0.0000";
  if (amount < 0.01) return `$${amount.toFixed(4)}`;
  if (amount < 1) return `$${amount.toFixed(3)}`;
  return `$${amount.toFixed(2)}`;
}
