"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Check,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Navigation,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import type { AnalyzedPlace, OriginPin } from "@/lib/types";

interface PlaceCardProps {
  place: AnalyzedPlace;
  isSelected: boolean;
  isSaved: boolean;
  isTopPick: boolean;
  originA: OriginPin;
  originB: OriginPin | null;
  onSelect: () => void;
  onToggleSave: () => void;
}

export function scoreColor(score: number): string {
  if (score >= 85) return "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40";
  if (score >= 70) return "bg-amber-500/20 text-amber-300 ring-amber-500/40";
  return "bg-slate-700/60 text-slate-300 ring-slate-500/30";
}

export function PlaceCard({
  place,
  isSelected,
  isSaved,
  isTopPick,
  originA,
  originB,
  onSelect,
  onToggleSave,
}: PlaceCardProps) {
  const leadPhoto = place.taggedPhotos[0];

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group cursor-pointer overflow-hidden rounded-2xl border transition-all ${
        isSelected
          ? "border-orange-400/70 bg-orange-500/[0.08] shadow-lg shadow-orange-950/30"
          : "border-white/10 bg-[#111622]/90 hover:border-white/20 hover:bg-[#151c2b]"
      }`}
    >
      <div className="flex gap-3 p-3">
        {/* Thumbnail */}
        <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-800">
          {leadPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={leadPhoto.url}
              alt={place.name}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-600">
              <MapPin className="h-5 w-5" />
            </div>
          )}
          {isTopPick && (
            <div className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-md bg-orange-500 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-950 shadow">
              <Sparkles className="h-2.5 w-2.5" />
              Top
            </div>
          )}
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-100">
                {place.name}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span>{place.neighborhood}</span>
                <span>·</span>
                <span className="flex items-center gap-0.5 text-amber-300">
                  <Star className="h-3 w-3 fill-amber-300" />
                  {place.rating.toFixed(1)}
                </span>
                <span>·</span>
                <span>{"$".repeat(place.priceLevel)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <div
                className={`rounded-lg px-2 py-1 font-mono text-xs font-bold ring-1 ${scoreColor(
                  place.matchScore
                )}`}
                title="Muse Ember Match Score"
              >
                {place.matchScore}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSave();
                }}
                aria-label="Save place"
                className={`rounded-lg p-1.5 transition ${
                  isSaved
                    ? "bg-orange-500/20 text-orange-300"
                    : "text-slate-500 hover:bg-white/10 hover:text-slate-200"
                }`}
              >
                <Bookmark
                  className={`h-3.5 w-3.5 ${isSaved ? "fill-orange-300" : ""}`}
                />
              </button>
            </div>
          </div>

          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-300">
            {place.summary}
          </p>

          {/* Travel Times + Theme Chips */}
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {place.travelMinutesA != null && (
              <span className="rounded-md bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-medium text-orange-200">
                A: ~{place.travelMinutesA}m {originA.mode === "pedestrian" ? "walk" : originA.mode === "bicycle" ? "bike" : "drive"}
              </span>
            )}
            {originB && place.travelMinutesB != null && (
              <span className="rounded-md bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200">
                B: ~{place.travelMinutesB}m {originB.mode === "pedestrian" ? "walk" : originB.mode === "bicycle" ? "bike" : "drive"}
              </span>
            )}
            {place.themes.slice(0, 3).map((t) => (
              <span
                key={t}
                className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-300"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface PlaceDetailDrawerProps {
  place: AnalyzedPlace;
  originA: OriginPin;
  originB: OriginPin | null;
  isSaved: boolean;
  onClose: () => void;
  onToggleSave: () => void;
}

/**
 * Places UI Kit Pro–inspired rich in-app venue sheet:
 * Filter BOTH venue photos AND grounded review quotes by Muse Ember theme chips,
 * inspect Stage-3 deep-dive trade-offs, and take action without leaving the app.
 */
export function PlaceDetailDrawer({
  place,
  originA,
  originB,
  isSaved,
  onClose,
  onToggleSave,
}: PlaceDetailDrawerProps) {
  const [activeTheme, setActiveTheme] = useState<string>("All");
  const [copiedInvite, setCopiedInvite] = useState(false);

  const allThemes = Array.from(
    new Set([
      ...place.themes,
      ...place.taggedPhotos.flatMap((p) => p.themes),
      ...place.taggedReviews.flatMap((r) => r.themes),
    ])
  );

  const filteredPhotos =
    activeTheme === "All"
      ? place.taggedPhotos
      : place.taggedPhotos.filter((p) => p.themes.includes(activeTheme));
  const displayPhotos =
    filteredPhotos.length > 0 ? filteredPhotos : place.taggedPhotos;

  const filteredReviews =
    activeTheme === "All"
      ? place.taggedReviews
      : place.taggedReviews.filter((r) => r.themes.includes(activeTheme));
  const displayReviews =
    filteredReviews.length > 0 ? filteredReviews : place.taggedReviews;

  const handleCopyInvite = async () => {
    const travelLine =
      originB && place.travelMinutesB != null
        ? `~${place.travelMinutesA} min from ${originA.label} · ~${place.travelMinutesB} min from ${originB.label}`
        : `~${place.travelMinutesA ?? 10} min from ${originA.label}`;
    const text = [
      `Let's meet at ${place.name} (${place.neighborhood})!`,
      `Address: ${place.address}`,
      `Travel: ${travelLine}`,
      `Why it fits (${place.matchScore}/100): ${place.summary}`,
      `Map: https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="pointer-events-auto flex max-h-[calc(100vh-7.5rem)] w-[430px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1420]/96 shadow-2xl backdrop-blur-xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-base font-bold text-white">
              {place.name}
            </h2>
            <span
              className={`rounded-lg px-2 py-0.5 font-mono text-xs font-bold ring-1 ${scoreColor(
                place.matchScore
              )}`}
            >
              {place.matchScore}/100
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{place.neighborhood}</span>
            <span>·</span>
            <span className="flex items-center gap-0.5 text-amber-300">
              <Star className="h-3.5 w-3.5 fill-amber-300" />
              {place.rating.toFixed(1)} ({place.reviewCount.toLocaleString()})
            </span>
            <span>·</span>
            <span>{"$".repeat(place.priceLevel)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* Interactive Theme Filter Bar (Places UI Kit Pro Pattern) */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Filter Photos & Reviews by Ember Theme</span>
            <span className="text-orange-300">In-App Context</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["All", ...allThemes].map((theme) => (
              <button
                key={theme}
                type="button"
                onClick={() => setActiveTheme(theme)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  activeTheme === theme
                    ? "bg-orange-500 text-slate-950 shadow"
                    : "bg-white/[0.07] text-slate-300 hover:bg-white/[0.14]"
                }`}
              >
                {theme}
              </button>
            ))}
          </div>
        </div>

        {/* Filtered Photo Carousel */}
        {displayPhotos.length > 0 && (
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {displayPhotos.map((photo) => (
              <div
                key={photo.photoId}
                className="w-56 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-slate-900"
              >
                <div className="relative h-32 w-full bg-slate-800">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt={photo.visualNote}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute bottom-1.5 left-1.5 flex flex-wrap gap-1">
                    {photo.themes.slice(0, 2).map((t) => (
                      <span
                        key={t}
                        className="rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-medium text-orange-200 backdrop-blur-sm"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="p-2 text-[11px] leading-snug text-slate-300">
                  {photo.visualNote}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Stage-3 Deep-Dive Verdict (if finalist) */}
        {place.deepDive && (
          <div className="rounded-xl border border-orange-500/30 bg-orange-500/[0.08] p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-orange-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Stage-3 Medium-Reasoning Deep Dive</span>
            </div>
            <p className="mt-1.5 leading-relaxed text-slate-200">
              {place.deepDive.whyItWins}
            </p>
            <div className="mt-2 grid gap-1.5 text-[11px] text-slate-300">
              {place.deepDive.fairnessNote && (
                <div>
                  <span className="text-slate-400">Reachability: </span>
                  {place.deepDive.fairnessNote}
                </div>
              )}
              <div>
                <span className="text-slate-400">Best time: </span>
                {place.deepDive.bestTimeToGo}
              </div>
              <div className="text-amber-200/90">
                <span className="text-amber-400">Trade-off: </span>
                {place.deepDive.tradeoff}
              </div>
            </div>
          </div>
        )}

        {/* Pros & Honest Caveats */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              Highlights
            </div>
            <ul className="mt-1.5 space-y-1 text-[11px] text-slate-200">
              {place.pros.map((pro, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                  <span>{pro}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              Caveats
            </div>
            <ul className="mt-1.5 space-y-1 text-[11px] text-slate-200">
              {place.caveats.map((cav, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
                  <span>{cav}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Grounded Review Quotes */}
        <div>
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Grounded Review Evidence ({displayReviews.length})
          </div>
          <div className="space-y-2">
            {displayReviews.map((rev) => (
              <div
                key={rev.reviewId}
                className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5 text-xs"
              >
                <p className="italic leading-relaxed text-slate-200">
                  &ldquo;{rev.quote}&rdquo;
                </p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span>
                    {rev.author || "Reviewer"}
                    {rev.rating ? ` · ${rev.rating}★` : ""}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {rev.themes.map((t) => (
                      <span
                        key={t}
                        className="rounded bg-white/[0.07] px-1.5 py-0.5 text-slate-300"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Address & Hours */}
        <div className="space-y-1 rounded-xl border border-white/8 bg-black/25 p-3 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{place.address}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{place.hours}</span>
          </div>
        </div>
      </div>

      {/* In-App Action Footer (Custom CTAs) */}
      <div className="flex items-center gap-2 border-t border-white/10 bg-[#0b0f18] p-3">
        <button
          type="button"
          onClick={handleCopyInvite}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-orange-400"
        >
          {copiedInvite ? (
            <>
              <Check className="h-3.5 w-3.5" />
              Copied Meetup Card!
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              {place.ctaLabel}
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleSave}
          className={`flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
            isSaved
              ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
              : "border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]"
          }`}
        >
          <Bookmark className={`h-3.5 w-3.5 ${isSaved ? "fill-orange-300" : ""}`} />
          {isSaved ? "Saved" : "Save"}
        </button>

        <a
          href={`https://www.google.com/maps/dir/?api=1&origin=${originA.lat},${originA.lng}&destination=${place.lat},${place.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
          title="Open turn-by-turn directions"
        >
          <Navigation className="h-3.5 w-3.5" />
          <ExternalLink className="h-3 w-3 opacity-60" />
        </a>
      </div>
    </div>
  );
}
