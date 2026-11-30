"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  ExternalLink,
  Globe,
  MapPin,
  Navigation,
  Share2,
  Sparkles,
  Star,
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

export function matchBadgeStyle(score: number): string {
  if (score >= 85)
    return "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-[#81c995] dark:ring-emerald-500/30";
  if (score >= 70)
    return "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-[#fdd663] dark:ring-amber-500/30";
  return "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-[#35363a] dark:text-[#bdc1c6] dark:ring-[#4a4d51]";
}

function StarRow({ rating }: { rating: number }) {
  const full = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5 text-[#fbbc04]">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`h-3 w-3 ${
            i <= full
              ? "fill-[#fbbc04] text-[#fbbc04]"
              : "text-slate-300 dark:text-[#5f6368]"
          }`}
        />
      ))}
    </span>
  );
}

/**
 * Google Maps–style search result row inside the left drawer (Light & Dark).
 */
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
  const modeShort = (m: OriginPin["mode"]) =>
    m === "pedestrian" ? "walk" : m === "bicycle" ? "bike" : "drive";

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
      className={`group cursor-pointer border-b border-slate-200/80 px-4 py-3.5 transition dark:border-[#3c4043] ${
        isSelected
          ? "bg-[#e8f0fe]/70 dark:bg-[#8ab4f8]/12"
          : "bg-white hover:bg-[#f8f9fa] dark:bg-[#202124] dark:hover:bg-[#28292c]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {/* Title + Match Badge */}
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold text-[#202124] group-hover:text-[#1a73e8] dark:text-[#e8eaed] dark:group-hover:text-[#8ab4f8]">
              {place.name}
            </h3>
            {isTopPick && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-bold text-white dark:bg-orange-400 dark:text-[#202124]">
                <Sparkles className="h-2.5 w-2.5" />
                Top Pick
              </span>
            )}
          </div>

          {/* Google Maps Rating & Category Line */}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            <span className="font-medium text-[#202124] dark:text-[#e8eaed]">
              {place.rating.toFixed(1)}
            </span>
            <StarRow rating={place.rating} />
            <span>({place.reviewCount.toLocaleString()})</span>
            <span>·</span>
            <span>{"$".repeat(place.priceLevel)}</span>
            <span>·</span>
            <span className="capitalize">{place.category}</span>
          </div>

          {/* Neighborhood + Travel Time Badges */}
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            <span>{place.neighborhood}</span>
            {place.travelMinutesA != null && (
              <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-[#c5221f] dark:bg-[#f28b82]/15 dark:text-[#f28b82]">
                A: {place.travelMinutesA}m {modeShort(originA.mode)}
              </span>
            )}
            {originB && place.travelMinutesB != null && (
              <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-[#1967d2] dark:bg-[#8ab4f8]/15 dark:text-[#8ab4f8]">
                B: {place.travelMinutesB}m {modeShort(originB.mode)}
              </span>
            )}
          </div>

          {/* Ember Verdict Summary */}
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#3c4043] dark:text-[#bdc1c6]">
            {place.summary}
          </p>

          {/* Match Score + Theme Chips */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ring-1 ${matchBadgeStyle(
                place.matchScore
              )}`}
            >
              {place.matchScore}% match
            </span>
            {place.themes.slice(0, 3).map((t) => (
              <span
                key={t}
                className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-[#3c4043] dark:border-[#3c4043] dark:bg-[#2d2e31] dark:text-[#bdc1c6]"
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        {/* Right Thumbnail (Classic Google Maps Result Style) */}
        <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-[#303134]">
          {leadPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={leadPhoto.url}
              alt={place.name}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-400">
              <MapPin className="h-5 w-5" />
            </div>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave();
            }}
            aria-label="Save place"
            className={`absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full shadow transition ${
              isSaved
                ? "bg-[#1a73e8] text-white dark:bg-[#8ab4f8] dark:text-[#202124]"
                : "bg-white/90 text-[#5f6368] hover:bg-white hover:text-[#1a73e8] dark:bg-[#202124]/85 dark:text-[#e8eaed] dark:hover:bg-[#303134] dark:hover:text-[#8ab4f8]"
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${
                isSaved ? "fill-current" : ""
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
}

interface PlaceDetailViewProps {
  place: AnalyzedPlace;
  originA: OriginPin;
  originB: OriginPin | null;
  isSaved: boolean;
  onBack: () => void;
  onToggleSave: () => void;
}

/**
 * Google Maps + Places UI Kit Pro–style full detail pane inside the left sheet (Light & Dark).
 */
export function PlaceDetailView({
  place,
  originA,
  originB,
  isSaved,
  onBack,
  onToggleSave,
}: PlaceDetailViewProps) {
  const [activeTheme, setActiveTheme] = useState<string>("All");
  const [activeTab, setActiveTab] = useState<"overview" | "reviews">("overview");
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
      `Ember Match (${place.matchScore}%): ${place.summary}`,
      `Google Maps: https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const directionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${originA.lat},${originA.lng}&destination=${place.lat},${place.lng}`;

  return (
    <div className="flex h-full flex-col bg-white text-[#202124] dark:bg-[#202124] dark:text-[#e8eaed]">
      {/* Back Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-[#3c4043]">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-[#3c4043] transition hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#303134]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to results
        </button>
        <span
          className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ring-1 ${matchBadgeStyle(
            place.matchScore
          )}`}
        >
          {place.matchScore}% Ember match
        </span>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto">
        {/* Hero Photo */}
        {displayPhotos[0] && (
          <div className="relative h-52 w-full bg-slate-100 dark:bg-[#303134]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={displayPhotos[0].url}
              alt={place.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-4 pb-3 pt-8 text-white">
              <div className="text-[11px] font-medium text-white/95">
                {displayPhotos[0].visualNote}
              </div>
            </div>
          </div>
        )}

        {/* Title & Rating Block */}
        <div className="px-4 pt-3.5">
          <h2 className="text-xl font-semibold tracking-tight text-[#202124] dark:text-[#e8eaed]">
            {place.name}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            <span className="font-semibold text-[#202124] dark:text-[#e8eaed]">
              {place.rating.toFixed(1)}
            </span>
            <StarRow rating={place.rating} />
            <span>({place.reviewCount.toLocaleString()})</span>
            <span>·</span>
            <span>{"$".repeat(place.priceLevel)}</span>
            <span>·</span>
            <span className="capitalize">{place.category}</span>
          </div>

          {/* Travel Time Pills */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {place.travelMinutesA != null && (
              <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-[#c5221f] dark:bg-[#f28b82]/15 dark:text-[#f28b82]">
                Origin A: ~{place.travelMinutesA} min
              </span>
            )}
            {originB && place.travelMinutesB != null && (
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-[#1967d2] dark:bg-[#8ab4f8]/15 dark:text-[#8ab4f8]">
                Origin B: ~{place.travelMinutesB} min
              </span>
            )}
          </div>
        </div>

        {/* Classic Google Maps Round Action Row */}
        <div className="mt-4 grid grid-cols-4 gap-2 border-y border-slate-200 px-4 py-3 text-center dark:border-[#3c4043]">
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col items-center gap-1"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1a73e8] text-white shadow-sm transition group-hover:bg-[#1765cc] dark:bg-[#8ab4f8] dark:text-[#202124] dark:group-hover:bg-[#aecbfa]">
              <Navigation className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-medium text-[#1a73e8] dark:text-[#8ab4f8]">
              Directions
            </span>
          </a>

          <button
            type="button"
            onClick={onToggleSave}
            className="group flex flex-col items-center gap-1"
          >
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition ${
                isSaved
                  ? "border-[#1a73e8] bg-[#e8f0fe] text-[#1a73e8] dark:border-[#8ab4f8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]"
                  : "border-slate-300 bg-white text-[#1a73e8] group-hover:bg-[#e8f0fe] dark:border-[#5f6368] dark:bg-[#28292c] dark:text-[#8ab4f8] dark:group-hover:bg-[#35363a]"
              }`}
            >
              <Bookmark className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} />
            </span>
            <span className="text-[11px] font-medium text-[#1a73e8] dark:text-[#8ab4f8]">
              {isSaved ? "Saved" : "Save"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCopyInvite}
            className="group flex flex-col items-center gap-1"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-[#1a73e8] transition group-hover:bg-[#e8f0fe] dark:border-[#5f6368] dark:bg-[#28292c] dark:text-[#8ab4f8] dark:group-hover:bg-[#35363a]">
              {copiedInvite ? (
                <Check className="h-4 w-4 text-emerald-600 dark:text-[#81c995]" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
            </span>
            <span className="text-[11px] font-medium text-[#1a73e8] dark:text-[#8ab4f8]">
              {copiedInvite ? "Copied!" : "Share"}
            </span>
          </button>

          {place.website ? (
            <a
              href={place.website}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center gap-1"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-[#1a73e8] transition group-hover:bg-[#e8f0fe] dark:border-[#5f6368] dark:bg-[#28292c] dark:text-[#8ab4f8] dark:group-hover:bg-[#35363a]">
                <Globe className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-medium text-[#1a73e8] dark:text-[#8ab4f8]">
                Website
              </span>
            </a>
          ) : (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                place.name + " " + place.address
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center gap-1"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-[#1a73e8] transition group-hover:bg-[#e8f0fe] dark:border-[#5f6368] dark:bg-[#28292c] dark:text-[#8ab4f8] dark:group-hover:bg-[#35363a]">
                <ExternalLink className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-medium text-[#1a73e8] dark:text-[#8ab4f8]">
                Google
              </span>
            </a>
          )}
        </div>

        {/* Google Maps Tabs: Overview / Reviews */}
        <div className="flex border-b border-slate-200 px-4 dark:border-[#3c4043]">
          {(
            [
              { id: "overview", label: "Overview" },
              { id: "reviews", label: `Reviews (${place.taggedReviews.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative mr-6 py-2.5 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? "text-[#1a73e8] dark:text-[#8ab4f8]"
                  : "text-[#5f6368] hover:text-[#202124] dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]"
              }`}
            >
              {tab.label}
              {activeTab === tab.id && (
                <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-[#1a73e8] dark:bg-[#8ab4f8]" />
              )}
            </button>
          ))}
        </div>

        {/* Places UI Kit Pro–Style Theme Filter Bar */}
        <div className="border-b border-slate-100 bg-[#f8f9fa] px-4 py-3 dark:border-[#3c4043] dark:bg-[#17181b]">
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
            <span>Filter photos & reviews by Ember theme</span>
            <span className="text-[#1a73e8] dark:text-[#8ab4f8]">
              Places Intelligence
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["All", ...allThemes].map((theme) => (
              <button
                key={theme}
                type="button"
                onClick={() => setActiveTheme(theme)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  activeTheme === theme
                    ? "bg-[#1a73e8] text-white shadow-sm dark:bg-[#8ab4f8] dark:text-[#202124]"
                    : "border border-slate-300 bg-white text-[#3c4043] hover:bg-slate-100 dark:border-[#5f6368] dark:bg-[#28292c] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                }`}
              >
                {theme}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4 p-4">
          {activeTab === "overview" ? (
            <>
              {/* Stage-3 Deep-Dive Verdict */}
              {place.deepDive && (
                <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3 text-xs dark:border-orange-500/30 dark:bg-orange-500/10">
                  <div className="flex items-center gap-1.5 font-semibold text-orange-800 dark:text-orange-300">
                    <Sparkles className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                    <span>Ember Stage-3 Deep Dive</span>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-[#202124] dark:text-[#e8eaed]">
                    {place.deepDive.whyItWins}
                  </p>
                  <div className="mt-2 space-y-1 text-[11px] text-[#3c4043] dark:text-[#bdc1c6]">
                    {place.deepDive.fairnessNote && (
                      <div>
                        <strong className="text-[#202124] dark:text-[#e8eaed]">
                          Reachability:
                        </strong>{" "}
                        {place.deepDive.fairnessNote}
                      </div>
                    )}
                    <div>
                      <strong className="text-[#202124] dark:text-[#e8eaed]">
                        Best time:
                      </strong>{" "}
                      {place.deepDive.bestTimeToGo}
                    </div>
                    <div className="text-amber-900 dark:text-[#fdd663]">
                      <strong>Trade-off:</strong> {place.deepDive.tradeoff}
                    </div>
                  </div>
                </div>
              )}

              {/* Photo Strip */}
              {displayPhotos.length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-semibold text-[#202124] dark:text-[#e8eaed]">
                    Themed Photos ({displayPhotos.length})
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {displayPhotos.map((ph) => (
                      <div
                        key={ph.photoId}
                        className="w-48 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#3c4043] dark:bg-[#28292c]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ph.url}
                          alt={ph.visualNote}
                          className="h-28 w-full object-cover"
                        />
                        <div className="p-2">
                          <div className="flex flex-wrap gap-1">
                            {ph.themes.slice(0, 2).map((t) => (
                              <span
                                key={t}
                                className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-[#1967d2] dark:bg-[#8ab4f8]/15 dark:text-[#8ab4f8]"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                            {ph.visualNote}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Pros & Caveats */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-[#81c995]">
                    Highlights
                  </div>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-[#202124] dark:text-[#e8eaed]">
                    {place.pros.map((pro, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600 dark:text-[#81c995]" />
                        <span>{pro}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 dark:border-amber-500/30 dark:bg-amber-500/10">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-[#fdd663]">
                    Good to know
                  </div>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-[#202124] dark:text-[#e8eaed]">
                    {place.caveats.map((cav, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600 dark:text-[#fdd663]" />
                        <span>{cav}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Address & Hours */}
              <div className="space-y-2 border-t border-slate-200 pt-3 text-xs text-[#3c4043] dark:border-[#3c4043] dark:text-[#bdc1c6]">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#8ab4f8]" />
                  <span>{place.address}</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#8ab4f8]" />
                  <span>{place.hours}</span>
                </div>
              </div>
            </>
          ) : null}

          {/* Grounded Reviews Section */}
          <div>
            <div className="mb-2 text-xs font-semibold text-[#202124] dark:text-[#e8eaed]">
              Review Highlights ({displayReviews.length})
            </div>
            <div className="space-y-2.5">
              {displayReviews.map((rev) => (
                <div
                  key={rev.reviewId}
                  className="rounded-xl border border-slate-200 bg-[#f8f9fa] p-3 text-xs dark:border-[#3c4043] dark:bg-[#28292c]"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#202124] dark:text-[#e8eaed]">
                      {rev.author || "Reviewer"}
                    </span>
                    {rev.rating && <StarRow rating={rev.rating} />}
                  </div>
                  <p className="mt-1.5 leading-relaxed text-[#3c4043] dark:text-[#bdc1c6]">
                    &ldquo;{rev.quote}&rdquo;
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {rev.themes.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#5f6368] ring-1 ring-slate-200 dark:bg-[#35363a] dark:text-[#bdc1c6] dark:ring-[#4a4d51]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Primary In-App CTA Footer */}
      <div className="border-t border-slate-200 bg-white p-3 dark:border-[#3c4043] dark:bg-[#202124]">
        <button
          type="button"
          onClick={handleCopyInvite}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1765cc] dark:bg-[#8ab4f8] dark:text-[#202124] dark:hover:bg-[#aecbfa]"
        >
          {copiedInvite ? (
            <>
              <Check className="h-4 w-4" />
              Meetup Card Copied to Clipboard
            </>
          ) : (
            <>
              <Share2 className="h-4 w-4" />
              {place.ctaLabel}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
