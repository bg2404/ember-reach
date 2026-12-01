"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Flame, Sparkles, X } from "lucide-react";
import type { BudgetSummary } from "@/lib/types";
import { formatUsd } from "@/lib/ember/pricing";

interface BudgetLedgerProps {
  budget: BudgetSummary | null;
  cumulativeFallbackUsd: number;
  mode: "live-ember" | "preview-no-key" | null;
  onOpenApiKey?: () => void;
}

export function BudgetLedger({
  budget,
  cumulativeFallbackUsd,
  mode,
  onOpenApiKey,
}: BudgetLedgerProps) {
  const [open, setOpen] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const prevCostRef = useRef<number>(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const cumulative = budget?.cumulativeSpendUsd ?? cumulativeFallbackUsd;
  const cap = budget?.budgetCapUsd ?? 10.0;
  const remaining = Math.max(0, cap - cumulative);
  const pctUsed = Math.min(100, (cumulative / cap) * 100);
  const runCost = budget?.runCostUsd ?? 0;
  const runLiveCost = budget?.runLiveCostUsd ?? runCost;
  const hasMixedCache =
    Boolean(budget) && !mode?.includes("preview") && runLiveCost > 0 && runLiveCost < runCost;

  useEffect(() => {
    if (runCost > 0 && runCost !== prevCostRef.current) {
      prevCostRef.current = runCost;
      setFlashing(true);
      const t = setTimeout(() => setFlashing(false), 620);
      return () => clearTimeout(t);
    }
  }, [runCost]);

  const isPreview = mode === "preview-no-key";
  const prefix = isPreview ? "≈ " : "";

  const triagePlacesCount = (budget?.calls ?? [])
    .filter((c) => c.stage === "triage")
    .reduce((sum, c) => sum + c.batchSize, 0);
  const totalPhotosCount = (budget?.calls ?? []).reduce(
    (sum, c) => sum + c.imagesSent,
    0
  );
  const allUnder200k =
    (budget?.calls ?? []).length === 0 ||
    (budget?.calls ?? []).every((c) => c.under200kTier);
  const over200kCount = (budget?.calls ?? []).filter(
    (c) => !c.under200kTier
  ).length;
  const isAllLocalCache =
    Boolean(budget) && !isPreview && (budget?.runLiveCostUsd ?? 0) === 0 && runCost > 0;

  return (
    <div ref={rootRef} className="pointer-events-auto relative">
      {/* Receipt Popover (anchored above the pill) */}
      {open && (
        <div className="er-float absolute bottom-12 right-0 z-30 flex max-h-[calc(100dvh-168px)] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl shadow-e3">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-fg-1">
              <Sparkles className="h-4 w-4 text-ember" />
              <span>Muse Ember receipt</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-xs font-medium ${
                  isPreview
                    ? "bg-surface-2 text-fg-3"
                    : "bg-primary-tint text-on-primary-tint"
                }`}
              >
                {isPreview ? "ESTIMATE" : "LIVE"}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close receipt"
                className="flex h-7 w-7 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {/* Hero Cost Number */}
            <div>
              {isAllLocalCache ? (
                <>
                  <div className="font-mono text-[28px] font-medium leading-8 tracking-tight text-fg-1 tabular-nums">
                    $0.0000 charged
                  </div>
                  <div className="mt-1 text-[13px] text-fg-3 tabular-nums">
                    served from local cache · would have cost {formatUsd(runCost)}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-mono text-[28px] font-medium leading-8 tracking-tight text-fg-1 tabular-nums">
                    {prefix}
                    {formatUsd(isPreview ? runCost : runLiveCost)}
                  </div>
                  <div className="mt-1 text-[13px] text-fg-3 tabular-nums">
                    {hasMixedCache
                      ? `charged live · ${formatUsd(runCost - runLiveCost)} saved via local cache`
                      : `this search · ${triagePlacesCount} places${
                          totalPhotosCount > 0 ? ` · ${totalPhotosCount} photos` : ""
                        }`}
                  </div>
                </>
              )}

              {budget && budget.runSavingsPct > 0 && (
                <div className="mt-2 flex items-center justify-between text-[13px] tabular-nums">
                  <span className="font-medium text-good">
                    {budget.runSavingsPct.toFixed(0)}% cheaper than naive high-effort
                  </span>
                  <span className="font-mono text-xs text-fg-3">
                    {formatUsd(budget.runNaiveCostUsd)} → {formatUsd(runCost)}
                  </span>
                </div>
              )}

              {isPreview && onOpenApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenApiKey();
                  }}
                  className="mt-2 text-[13px] font-medium text-primary hover:underline"
                >
                  Add API key to run live →
                </button>
              )}
            </div>

            {/* Per-Call Line Items */}
            {budget && budget.calls.length > 0 && (
              <div className="border-t border-line pt-3">
                <div className="space-y-2.5">
                  {(() => {
                    let triageNum = 0;
                    return budget.calls.map((c) => {
                      const label =
                        c.stage === "plan"
                          ? `Intent plan · ${c.effort}`
                          : c.stage === "triage"
                            ? `Triage ${++triageNum} · ${c.effort}`
                            : `Synthesis · top ${c.batchSize} · ${c.effort}`;
                      return (
                        <div key={c.callId} className="text-[13px]">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="truncate font-medium text-fg-1">
                              {label}
                              {c.cachedTokens > 0 && (
                                <span className="ml-1.5 font-normal text-fg-3">
                                  · cached
                                </span>
                              )}
                              {c.fromLocalCache && (
                                <span className="ml-1.5 font-normal text-fg-3">
                                  · local
                                </span>
                              )}
                            </span>
                        <span className="shrink-0 font-mono text-xs font-medium text-fg-1 tabular-nums">
                          {prefix}
                          {formatUsd(c.costUsd)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-fg-3 tabular-nums">
                        {c.promptTokens.toLocaleString()} in (
                        {c.cachedTokens.toLocaleString()} cached) ·{" "}
                        {c.completionTokens.toLocaleString()} out
                        {c.imagesSent > 0 ? ` · ${c.imagesSent} img` : ""} ·{" "}
                        {(c.latencyMs / 1000).toFixed(1)}s
                      </div>
                        </div>
                      );
                    });
                  })()}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-dashed border-outline pt-2.5 text-[13px] font-medium text-fg-1 tabular-nums">
                  <span>Total</span>
                  <span className="font-mono">
                    {prefix}
                    {formatUsd(runCost)}
                  </span>
                </div>
              </div>
            )}

            {/* Efficiency Summary Rows */}
            {budget && (
              <div className="space-y-2 border-t border-line pt-3 text-xs">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-fg-3">Prompt cache</span>
                  <span className="text-right text-fg-2 tabular-nums">
                    <strong className="font-mono font-medium text-fg-1">
                      {budget.cacheHitPct.toFixed(1)}%
                    </strong>{" "}
                    · {budget.runCachedTokens.toLocaleString()} of{" "}
                    {budget.runPromptTokens.toLocaleString()} tok at $0.004/1M
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-fg-3">Reasoning</span>
                  <span className="text-right text-fg-2 tabular-nums">
                    {budget.runReasoningTokens.toLocaleString()} tokens; medium
                    only for top 4
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-fg-3">Pricing tier</span>
                  {allUnder200k ? (
                    <span className="inline-flex items-center gap-1 font-medium text-good">
                      <Check className="h-3.5 w-3.5" />
                      every call under 200K
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-medium text-warn">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {over200kCount} calls over 200K (3× rates)
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Cumulative $10 Hackathon Budget */}
            <div className="border-t border-line pt-3">
              <div className="flex items-center justify-between text-xs text-fg-2 tabular-nums">
                <span>
                  Budget{" "}
                  <strong className="font-mono font-medium text-fg-1">
                    {formatUsd(cumulative)}
                  </strong>{" "}
                  of ${cap.toFixed(2)}
                </span>
                <span className="font-mono text-fg-3">
                  {pctUsed.toFixed(2)}%
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-surface-3">
                <div
                  className="h-full min-w-[2px] rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${pctUsed}%` }}
                />
              </div>
              <div className="mt-1.5 text-xs text-fg-3 tabular-nums">
                {budget
                  ? `≈ ${budget.estimatedRunsRemaining.toLocaleString()} searches left at this cost`
                  : `$${remaining.toFixed(2)} remaining in $10.00 cap`}
              </div>
              <div className="mt-2 font-mono text-xs text-fg-3">
                $0.10/1M in · $0.004/1M cached · $0.50/1M out
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Always-Visible Compact Pill (40px high, floating chrome) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`er-float flex h-10 max-w-[210px] items-center gap-1.5 rounded-full px-3.5 font-mono text-[13px] font-medium text-fg-1 tabular-nums transition hover:bg-surface-1 ${
          flashing ? "er-budget-flash" : ""
        }`}
        aria-expanded={open}
        aria-label="Open Muse Ember budget receipt"
      >
        <Flame className="h-4 w-4 shrink-0 text-ember" />
        <span>
          {isPreview ? "≈" : ""}
          {formatUsd(runCost)}
        </span>
        <span className="er-budget-extra text-fg-3">
          · ${remaining.toFixed(2)} left
        </span>
      </button>
    </div>
  );
}
