"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, Plus, Sparkles, X } from "lucide-react";
import type { OriginPin, PresetScenario } from "@/lib/types";
import { originDisplayName } from "@/lib/origins";

const MAX_CUSTOM_PRESETS = 8;

interface PresetRailProps {
  builtInPresets: PresetScenario[];
  customPresets: PresetScenario[];
  activePresetId: string;
  onApplyPreset: (preset: PresetScenario) => void;
  onCreatePresetFromAI: (
    description: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveCurrentPreset: (name: string) => void;
  onDeleteCustomPreset: (preset: PresetScenario) => void;
}

function buildTooltip(preset: PresetScenario): string {
  if (!preset.origins.length) return preset.subtitle;
  const names = preset.origins.map((o) => originDisplayName(o)).join(" & ");
  const places = preset.origins
    .map((o) => o.label.replace(/\s*\([^)]*\)/g, "").trim())
    .slice(0, 3)
    .join(" × ");
  const mins = preset.origins[0]?.minutes ?? 15;
  const mode =
    preset.origins[0]?.mode === "pedestrian"
      ? "walk"
      : preset.origins[0]?.mode === "bicycle"
        ? "bike"
        : "drive";
  return `${names} · ${places} · ${mins} min ${mode}`;
}

export function PresetRail({
  builtInPresets,
  customPresets,
  activePresetId,
  onApplyPreset,
  onCreatePresetFromAI,
  onSaveCurrentPreset,
  onDeleteCustomPreset,
}: PresetRailProps) {
  const [open, setOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const [aiDraft, setAiDraft] = useState("");
  const [saveName, setSaveName] = useState("");
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const atCap = customPresets.length >= MAX_CUSTOM_PRESETS;
  const allPresets = [...builtInPresets, ...customPresets];

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateFade = () => {
      setCanScrollRight(el.scrollWidth - el.scrollLeft - el.clientWidth > 4);
    };
    updateFade();
    const ro = new ResizeObserver(updateFade);
    ro.observe(el);
    el.addEventListener("scroll", updateFade, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", updateFade);
    };
  }, [allPresets.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (
        popRef.current &&
        !popRef.current.contains(e.target as Node) &&
        btnRef.current &&
        !btnRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleToggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setAnchorRect(r);
    setErrorMsg(null);
    setOpen(true);
  };

  const handleAiSubmit = async () => {
    const clean = aiDraft.trim();
    if (!clean || creating || atCap) return;
    setCreating(true);
    setErrorMsg(null);
    const res = await onCreatePresetFromAI(clean);
    setCreating(false);
    if (res.ok) {
      setAiDraft("");
      setOpen(false);
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
        }
      });
    } else {
      setErrorMsg(res.error || "Couldn't build that. Say who and where.");
    }
  };

  const handleSaveCurrent = () => {
    const clean = saveName.trim();
    if (!clean || atCap) return;
    onSaveCurrentPreset(clean);
    setSaveName("");
    setErrorMsg(null);
    setOpen(false);
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
      }
    });
  };

  // Clamp fixed popover inside viewport
  const popLeft = anchorRect
    ? Math.max(
        16,
        Math.min(anchorRect.left, (typeof window !== "undefined" ? window.innerWidth : 1200) - 336)
      )
    : 440;
  const popTop = anchorRect ? anchorRect.bottom + 8 : 56;

  return (
    <>
      <div className="pointer-events-none flex min-w-0 flex-1 items-center gap-1.5 py-0.5">
        {/* Scrollable preset chips — shrink-wraps when all fit so + New sits directly beside them */}
        <div
          className="min-w-0 overflow-hidden"
          style={
            canScrollRight
              ? {
                  maskImage:
                    "linear-gradient(to right, black calc(100% - 20px), transparent 100%)",
                  WebkitMaskImage:
                    "linear-gradient(to right, black calc(100% - 20px), transparent 100%)",
                }
              : undefined
          }
        >
          <div
            ref={scrollRef}
            className={`no-scrollbar pointer-events-auto flex items-center gap-1.5 overflow-x-auto ${
              canScrollRight ? "pr-5" : ""
            }`}
          >
            {allPresets.map((preset) => {
              const active = activePresetId === preset.id;
              const isCustom = Boolean(preset.isCustom);
              return (
                <div
                  key={preset.id}
                  className={`group relative flex h-8 shrink-0 items-center rounded-full text-[13px] font-medium transition ${
                    active
                      ? "bg-primary-tint text-on-primary-tint shadow-e1"
                      : "er-float text-fg-2 hover:bg-surface-1 hover:text-fg-1"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onApplyPreset(preset)}
                    title={buildTooltip(preset)}
                    className={`flex h-full items-center gap-1.5 ${
                      isCustom ? "pl-3 pr-1.5" : "px-3"
                    }`}
                  >
                    <span>{preset.chipLabel || preset.title}</span>
                    {preset.origins.length > 0 && (
                      <span
                        className={`text-xs tabular-nums ${
                          active ? "opacity-80" : "text-fg-3"
                        }`}
                      >
                        · {preset.origins.length}
                      </span>
                    )}
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomPreset(preset);
                      }}
                      aria-label={`Remove ${preset.chipLabel || preset.title}`}
                      className={`mr-1.5 flex h-4 w-4 items-center justify-center rounded-full transition hover:bg-surface-3 ${
                        active
                          ? "opacity-100"
                          : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
                      }`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Pinned + New preset button outside scroller */}
        <button
          ref={btnRef}
          type="button"
          onClick={handleToggle}
          className={`er-float pointer-events-auto flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium transition ${
            open
              ? "bg-primary-tint text-on-primary-tint"
              : "text-fg-2 hover:bg-surface-1 hover:text-fg-1"
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New</span>
        </button>
      </div>

      {/* Fixed-position New Preset Popover */}
      {open && (
        <div
          ref={popRef}
          style={{ left: popLeft, top: popTop }}
          className="er-float pointer-events-auto fixed z-30 w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl p-3.5 shadow-e3"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-fg-1">
              <Sparkles className="h-3.5 w-3.5 text-ember" />
              <span>New preset</span>
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="flex h-6 w-6 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg-1"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {atCap ? (
            <p className="text-xs text-fg-3">
              Remove a preset to add another.
            </p>
          ) : (
            <>
              {/* AI preset generator */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={aiDraft}
                  readOnly={creating}
                  onChange={(e) => {
                    setAiDraft(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAiSubmit();
                    }
                  }}
                  placeholder="Describe it, e.g. ramen with Jason in Brickell…"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-outline bg-surface-1 px-2.5 text-[13px] text-fg-1 placeholder:text-fg-off focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!aiDraft.trim() || creating}
                  onClick={handleAiSubmit}
                  aria-label="Create preset"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary transition hover:bg-primary-hover disabled:bg-surface-2 disabled:text-fg-off"
                >
                  {creating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4" />
                  )}
                </button>
              </div>

              {errorMsg && (
                <p className="mt-1.5 text-xs text-bad">{errorMsg}</p>
              )}

              <div className="my-3 flex items-center gap-2 text-xs text-fg-3">
                <span className="h-px flex-1 bg-line" />
                <span>or</span>
                <span className="h-px flex-1 bg-line" />
              </div>

              {/* Save current setup */}
              <div className="text-xs font-medium text-fg-3">
                Save current setup
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="text"
                  value={saveName}
                  maxLength={18}
                  onChange={(e) => setSaveName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSaveCurrent();
                    }
                  }}
                  placeholder="Name, e.g. Rooftop"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-outline bg-surface-1 px-2.5 text-[13px] text-fg-1 placeholder:text-fg-off focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!saveName.trim()}
                  onClick={handleSaveCurrent}
                  className="h-9 shrink-0 rounded-full bg-primary-tint px-3.5 text-[13px] font-medium text-on-primary-tint transition hover:bg-primary hover:text-on-primary disabled:opacity-45"
                >
                  Save
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
