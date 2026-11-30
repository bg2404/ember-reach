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
    <div className="pointer-events-auto w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl border border-white/12 bg-[#0d121d]/92 shadow-2xl backdrop-blur-xl">
      {/* Compact Always-Visible Header */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03]"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
            <Flame className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <span>$10 Ember Budget Ledger</span>
              {mode === "preview-no-key" && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                  EST
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              {budget ? (
                <>
                  This search:{" "}
                  <span className="font-mono font-semibold text-emerald-400">
                    {formatUsd(budget.runCostUsd)}
                  </span>{" "}
                  ·{" "}
                  <span className="text-orange-300">
                    {budget.runSavingsPct.toFixed(0)}% cheaper
                  </span>
                </>
              ) : (
                <span>
                  Spent {formatUsd(cumulative)} / ${cap.toFixed(2)} cap
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="text-slate-400">
          {expanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </div>
      </button>

      {/* Progress Bar */}
      <div className="px-4 pb-3">
        <div className="flex items-center justify-between text-[10px] text-slate-400">
          <span>
            Cumulative live spend:{" "}
            <strong className="font-mono text-slate-200">
              {formatUsd(cumulative)}
            </strong>
          </span>
          <span>
            {budget
              ? `~${budget.estimatedRunsRemaining.toLocaleString()} runs left`
              : `$${cap.toFixed(2)} cap`}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-emerald-400 transition-all duration-500"
            style={{ width: `${Math.max(1.5, pctUsed)}%` }}
          />
        </div>
      </div>

      {/* Expanded Telemetry Details */}
      {expanded && budget && (
        <div className="border-t border-white/10 px-4 py-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5">
              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <Database className="h-3 w-3 text-cyan-400" />
                <span>Prompt Cache Hit</span>
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-cyan-300">
                {budget.cacheHitPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500">
                {budget.runCachedTokens.toLocaleString()} /{" "}
                {budget.runPromptTokens.toLocaleString()} tok @ $0.004/1M
              </div>
            </div>

            <div className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5">
              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <TrendingDown className="h-3 w-3 text-emerald-400" />
                <span>vs. Naive High-Effort</span>
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-emerald-400">
                -{budget.runSavingsPct.toFixed(0)}%
              </div>
              <div className="text-[10px] text-slate-500">
                {formatUsd(budget.runCostUsd)} vs{" "}
                {formatUsd(budget.runNaiveCostUsd)}
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300 ring-1 ring-emerald-500/20">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              All calls ≤ 200K pricing cliff
            </span>
            <span className="font-mono text-[10px]">
              {budget.runReasoningTokens.toLocaleString()} reasoning tok
            </span>
          </div>

          {/* Per-Call Breakdown */}
          <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto pr-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Pipeline Calls ({budget.calls.length})
            </div>
            {budget.calls.map((c) => (
              <div
                key={c.callId}
                className="flex items-center justify-between rounded-lg border border-white/6 bg-black/25 px-2.5 py-1.5 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Cpu className="h-3 w-3 shrink-0 text-orange-400" />
                    <span className="truncate font-medium text-slate-200">
                      {c.stage === "triage"
                        ? `Triage (${c.batchSize} places)`
                        : `Synthesis (top ${c.batchSize})`}
                    </span>
                    <span
                      className={`rounded px-1 py-0.2 text-[9px] font-semibold uppercase ${
                        c.effort === "minimal"
                          ? "bg-cyan-500/15 text-cyan-300"
                          : "bg-orange-500/20 text-orange-300"
                      }`}
                    >
                      {c.effort}
                    </span>
                    {c.fromLocalCache && (
                      <span className="rounded bg-slate-700/80 px-1 text-[9px] text-slate-300">
                        disk-cache
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    {c.promptTokens.toLocaleString()} in (
                    {c.cachedTokens.toLocaleString()} cached) ·{" "}
                    {c.completionTokens.toLocaleString()} out
                    {c.imagesSent > 0 ? ` · ${c.imagesSent} img` : ""}
                  </div>
                </div>
                <div className="ml-2 text-right font-mono text-[11px] font-semibold text-emerald-300">
                  {formatUsd(c.costUsd)}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex items-center gap-1.5 text-[10px] text-slate-500">
            <Coins className="h-3 w-3 shrink-0" />
            <span>
              Rates: $0.10/1M in · $0.004/1M cached · $0.50/1M out (≤200K)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
