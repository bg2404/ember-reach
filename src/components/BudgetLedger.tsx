"use client";

import React, { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Coins,
  Cpu,
  Database,
  Flame,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import type { BudgetSummary } from "@/lib/types";
import { formatUsd } from "@/lib/ember/pricing";

interface BudgetLedgerProps {
  budget: BudgetSummary | null;
  cumulativeFallbackUsd: number;
  mode: "live-ember" | "preview-no-key" | null;
}

export function BudgetLedger({
  budget,
  cumulativeFallbackUsd,
  mode,
}: BudgetLedgerProps) {
  const [expanded, setExpanded] = useState(false);

  const cumulative = budget?.cumulativeSpendUsd ?? cumulativeFallbackUsd;
  const cap = budget?.budgetCapUsd ?? 10.0;
  const pctUsed = Math.min(100, (cumulative / cap) * 100);

  return (
    <div className="gmaps-shadow-lg pointer-events-auto w-[336px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 text-[#202124] backdrop-blur-md dark:border-[#3c4043] dark:bg-[#202124]/95 dark:text-[#e8eaed]">
      {/* Compact Header Pill */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-[#2d2e31]"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-50 text-orange-600 ring-1 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-400 dark:ring-orange-500/30">
            <Flame className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#202124] dark:text-[#e8eaed]">
              <span>Muse Ember $10 Budget</span>
              {mode === "preview-no-key" && (
                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  EST
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
              {budget ? (
                <>
                  Search:{" "}
                  <span className="font-mono font-semibold text-emerald-700 dark:text-[#81c995]">
                    {formatUsd(budget.runCostUsd)}
                  </span>{" "}
                  ·{" "}
                  <span className="font-medium text-orange-700 dark:text-orange-300">
                    {budget.runSavingsPct.toFixed(0)}% saved
                  </span>
                </>
              ) : (
                <span>
                  Spent {formatUsd(cumulative)} of ${cap.toFixed(2)}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="text-[#5f6368] dark:text-[#9aa0a6]">
          {expanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </div>
      </button>

      {/* Progress Strip */}
      <div className="px-3.5 pb-2.5">
        <div className="flex items-center justify-between text-[10px] text-[#5f6368] dark:text-[#9aa0a6]">
          <span>
            Live spend:{" "}
            <strong className="font-mono text-[#202124] dark:text-[#e8eaed]">
              {formatUsd(cumulative)}
            </strong>{" "}
            / ${cap.toFixed(2)}
          </span>
          <span>
            {budget
              ? `~${budget.estimatedRunsRemaining.toLocaleString()} searches left`
              : "muse-ember-1.0"}
          </span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#35363a]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#1a73e8] via-emerald-500 to-orange-500 transition-all duration-500 dark:from-[#8ab4f8] dark:via-[#81c995] dark:to-orange-400"
            style={{ width: `${Math.max(2, pctUsed)}%` }}
          />
        </div>
      </div>

      {/* Expanded Call-by-Call Telemetry */}
      {expanded && budget && (
        <div className="border-t border-slate-200 bg-[#f8f9fa] px-3.5 py-3 text-xs dark:border-[#3c4043] dark:bg-[#17181b]">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-[#3c4043] dark:bg-[#28292c]">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">
                <Database className="h-3 w-3 text-[#1a73e8] dark:text-[#8ab4f8]" />
                <span>Prompt Cache Hit</span>
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
                {budget.cacheHitPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-[#5f6368] dark:text-[#9aa0a6]">
                {budget.runCachedTokens.toLocaleString()} /{" "}
                {budget.runPromptTokens.toLocaleString()} @ $0.004/1M
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-[#3c4043] dark:bg-[#28292c]">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">
                <TrendingDown className="h-3 w-3 text-emerald-600 dark:text-[#81c995]" />
                <span>vs. Naive High-Effort</span>
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-emerald-700 dark:text-[#81c995]">
                -{budget.runSavingsPct.toFixed(0)}%
              </div>
              <div className="text-[10px] text-[#5f6368] dark:text-[#9aa0a6]">
                {formatUsd(budget.runCostUsd)} vs{" "}
                {formatUsd(budget.runNaiveCostUsd)}
              </div>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-[#81c995]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-[#81c995]" />
              All calls ≤ 200K pricing cliff
            </span>
            <span className="font-mono text-[10px]">
              {budget.runReasoningTokens.toLocaleString()} reasoning tok
            </span>
          </div>

          <div className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto pr-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
              Pipeline Calls ({budget.calls.length})
            </div>
            {budget.calls.map((c) => (
              <div
                key={c.callId}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-[#3c4043] dark:bg-[#28292c]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Cpu className="h-3 w-3 shrink-0 text-orange-500 dark:text-orange-400" />
                    <span className="truncate font-medium text-[#202124] dark:text-[#e8eaed]">
                      {c.stage === "triage"
                        ? `Triage (${c.batchSize} places)`
                        : `Synthesis (top ${c.batchSize})`}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                        c.effort === "minimal"
                          ? "bg-blue-50 text-[#1a73e8] dark:bg-[#8ab4f8]/15 dark:text-[#8ab4f8]"
                          : "bg-orange-50 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300"
                      }`}
                    >
                      {c.effort}
                    </span>
                    {c.fromLocalCache && (
                      <span className="rounded-full bg-slate-100 px-1.5 text-[9px] text-slate-600 dark:bg-[#3c4043] dark:text-[#bdc1c6]">
                        cache
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#5f6368] dark:text-[#9aa0a6]">
                    {c.promptTokens.toLocaleString()} in (
                    {c.cachedTokens.toLocaleString()} cached) ·{" "}
                    {c.completionTokens.toLocaleString()} out
                    {c.imagesSent > 0 ? ` · ${c.imagesSent} img` : ""}
                  </div>
                </div>
                <div className="ml-2 text-right font-mono text-[11px] font-semibold text-emerald-700 dark:text-[#81c995]">
                  {formatUsd(c.costUsd)}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[#5f6368] dark:text-[#9aa0a6]">
            <Coins className="h-3 w-3 shrink-0" />
            <span>
              $0.10/1M in · $0.004/1M cached · $0.50/1M out (≤200K)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
