"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Info,
  MapPin,
  Minus,
  Navigation,
  Scale,
  Share2,
  Sparkles,
  Star,
} from "lucide-react";
import type { AnalyzedPlace, OriginPin, TravelMode } from "@/lib/types";
import {
  originChipCss,
  originDisplayName,
  originFullLabel,
  originHex,
} from "@/lib/origins";

function FractionalStars({
  rating,
  size = 14,
}: {
  rating: number;
  size?: number;
}) {
  const pct = Math.max(0, Math.min(100, (rating / 5) * 100));
  return (
    <span
      className="relative inline-flex align-middle"
      style={{ height: size }}
      aria-label={`${rating.toFixed(1)} out of 5 stars`}
    >
      <span className="inline-flex gap-[1px] text-outline">
        {[0, 1, 2, 3, 4].map((i) => (
          <Star key={i} style={{ width: size, height: size }} />
        ))}
      </span>
      <span
        className="absolute left-0 top-0 inline-flex gap-[1px] overflow-hidden text-star"
        style={{ width: `${pct}%` }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <Star
            key={i}
            className="shrink-0 fill-current"
            style={{ width: size, height: size }}
          />
        ))}
      </span>
    </span>
  );
}

function googleTravelMode(mode: TravelMode): string {
  if (mode === "pedestrian") return "walking";
  if (mode === "bicycle") return "bicycling";
  return "driving";
}

function modeNoun(mode: TravelMode): string {
  if (mode === "pedestrian") return "walk";
  if (mode === "bicycle") return "bike";
  return "drive";
}

interface PlaceCardProps {
  place: AnalyzedPlace;
  isHovered: boolean;
  isSaved: boolean;
  isTopPick: boolean;
  origins: OriginPin[];
  theme: "light" | "dark";
  stale: boolean;
  onSelect: () => void;
  onHover: (hovered: boolean) => void;
  onToggleSave: () => void;
}

export function PlaceCard({
  place,
  isHovered,
  isSaved,
  isTopPick,
  origins,
  theme,
  stale,
  onSelect,
  onHover,
  onToggleSave,
}: PlaceCardProps) {
  const leadPhoto = place.taggedPhotos[0];
  const scoreClass = place.matchScore >= 85 ? "text-good" : "text-fg-2";
  const isDark = theme === "dark";
  const byOrigin = place.travelMinutesByOrigin ?? {};

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative cursor-pointer px-4 py-3 transition ${
        isHovered ? "bg-surface-1" : "bg-surface hover:bg-surface-1"
      } ${stale ? "opacity-50" : ""}`}
    >
      <div className="pointer-events-none absolute inset-x-4 bottom-0 h-px bg-line" />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {isTopPick && (
            <div className="mb-0.5 flex items-center gap-1 text-xs font-medium text-ember-fg">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ember top pick</span>
            </div>
          )}

          <h3 className="truncate text-base font-medium leading-6 text-fg-1">
            {place.name}
          </h3>

          {/* Rating Row */}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] leading-[18px] text-fg-3 tabular-nums">
            <span className="font-medium text-fg-1">
              {place.rating.toFixed(1)}
            </span>
            <FractionalStars rating={place.rating} size={13} />
            <span>({place.reviewCount.toLocaleString()})</span>
            <span>·</span>
            <span>{"$".repeat(place.priceLevel)}</span>
          </div>

          {/* Meta Row: Category · Neighborhood · N-person Travel */}
          <div className="mt-0.5 flex items-center gap-1.5 text-[13px] leading-[18px] text-fg-3 tabular-nums">
            <span className="shrink-0 capitalize">{place.category}</span>
            <span className="shrink-0">·</span>
            <span className="min-w-0 truncate">{place.neighborhood}</span>

            {origins.length === 1 && byOrigin[origins[0].id] != null && (
              <>
                <span className="shrink-0">·</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-fg-2">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: originHex(0, isDark) }}
                  />
                  {byOrigin[origins[0].id]} min
                </span>
              </>
            )}

            {origins.length === 2 && (
              <>
                <span className="shrink-0">·</span>
                <span className="inline-flex shrink-0 items-center gap-2 text-fg-2">
                  {origins.map((o, idx) =>
                    byOrigin[o.id] != null ? (
                      <span
                        key={o.id}
                        title={`${originFullLabel(o)}: ~${byOrigin[o.id]} min`}
                        className="inline-flex items-center gap-1"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: originHex(idx, isDark) }}
                        />
                        {o.name?.trim() && (
                          <span className="max-w-[54px] truncate text-fg-3">
                            {o.name.trim()}
                          </span>
                        )}
                        {byOrigin[o.id]}m
                      </span>
                    ) : null
                  )}
                </span>
              </>
            )}

            {origins.length >= 3 && place.minTravelMinutes != null && (
              <>
                <span className="shrink-0">·</span>
                <span className="shrink-0 text-fg-2">
                  {place.minTravelMinutes}–{place.maxTravelMinutes} min · avg{" "}
                  {Math.round(place.avgTravelMinutes ?? place.minTravelMinutes)}
                </span>
              </>
            )}
          </div>

          <p className="mt-1.5 line-clamp-2 text-[13px] leading-[18px] text-fg-2">
            {place.summary}
          </p>

          <div className="mt-1.5 truncate text-[13px] leading-[18px] text-fg-3">
            <span className={`font-medium tabular-nums ${scoreClass}`}>
              {place.matchScore}% match
            </span>
            {place.themes.slice(0, 2).map((t) => (
              <span key={t}> · {t}</span>
            ))}
          </div>
        </div>

        <div className="relative h-[84px] w-[84px] shrink-0 overflow-hidden rounded-lg bg-surface-2">
          {leadPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={leadPhoto.url}
              alt={place.name}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-fg-off">
              <MapPin className="h-5 w-5" />
            </div>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave();
            }}
            aria-label={isSaved ? "Remove from saved" : "Save place"}
            className={`absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full shadow-e1 transition ${
              isSaved
                ? "bg-primary text-on-primary opacity-100"
                : "bg-surface/90 text-fg-2 opacity-0 hover:bg-surface hover:text-primary focus-visible:opacity-100 group-hover:opacity-100"
            }`}
          >
            <Bookmark className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} />
          </button>
        </div>
      </div>
    </div>
  );
}

interface PlaceDetailViewProps {
  place: AnalyzedPlace;
  customThemes: string[];
  origins: OriginPin[];
  theme: "light" | "dark";
  isSaved: boolean;
  onBack: () => void;
  onToggleSave: () => void;
  onNotify: (message: string) => void;
}

export function PlaceDetailView({
  place,
  customThemes,
  origins,
  theme,
  isSaved,
  onBack,
  onToggleSave,
  onNotify,
}: PlaceDetailViewProps) {
  const [activeTheme, setActiveTheme] = useState<string>("All");
  const [slideIdx, setSlideIdx] = useState(0);
  const [dirMenuOpen, setDirMenuOpen] = useState(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const isDark = theme === "dark";
  const byOrigin = place.travelMinutesByOrigin ?? {};

  const allThemes = useMemo(() => {
    const counts = new Map<string, number>();
    const bump = (t: string) => counts.set(t, (counts.get(t) ?? 0) + 1);
    place.taggedPhotos.forEach((p) => p.themes.forEach(bump));
    place.taggedReviews.forEach((r) => r.themes.forEach(bump));
    place.themes.forEach((t) => {
      if (!counts.has(t)) counts.set(t, 0);
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [place]);

  const filteredPhotos = useMemo(
    () =>
      activeTheme === "All"
        ? place.taggedPhotos
        : place.taggedPhotos.filter((p) => p.themes.includes(activeTheme)),
    [place.taggedPhotos, activeTheme]
  );

  const filteredReviews = useMemo(
    () =>
      activeTheme === "All"
        ? place.taggedReviews
        : place.taggedReviews.filter((r) => r.themes.includes(activeTheme)),
    [place.taggedReviews, activeTheme]
  );

  const placeThemesLower = useMemo(
    () => new Set(place.themes.map((t) => t.toLowerCase())),
    [place.themes]
  );

  const buildDirectionsUrl = (origin: OriginPin) =>
    `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${place.lat},${place.lng}&travelmode=${googleTravelMode(
      origin.mode
    )}`;

  const handleShare = async () => {
    const travelLines = origins.map((o) => {
      const m = byOrigin[o.id];
      return `${originDisplayName(o)}: ~${m ?? "?"} min ${modeNoun(o.mode)} from ${o.label}`;
    });
    const text = [
      `Meet at ${place.name} (${place.neighborhood})`,
      `Address: ${place.address}`,
      ...travelLines,
      `Match (${place.matchScore}%): ${place.summary}`,
      `Map: https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${place.ctaLabel || "Invite"} — copied`);
    } catch {
      onNotify("Could not access clipboard");
    }
  };

  const handleCopyAllDirections = async () => {
    const lines = origins.map(
      (o) => `${originFullLabel(o)}: ${buildDirectionsUrl(o)}`
    );
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setDirMenuOpen(false);
      onNotify("All route links copied");
    } catch {
      // ignore
    }
  };

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(place.address);
      onNotify("Address copied");
    } catch {
      // ignore
    }
  };

  const longestOrigin = useMemo(() => {
    if (origins.length < 2) return null;
    let best: { id: string; name?: string; mins: number } | null = null;
    for (const o of origins) {
      const m = byOrigin[o.id];
      if (typeof m === "number" && (!best || m > best.mins)) {
        best = { id: o.id, name: o.name, mins: m };
      }
    }
    return best;
  }, [origins, byOrigin]);

  const scrollToSlide = (nextIdx: number) => {
    const el = carouselRef.current;
    if (!el || filteredPhotos.length === 0) return;
    const clamped =
      (nextIdx + filteredPhotos.length) % filteredPhotos.length;
    el.scrollTo({ left: clamped * el.clientWidth, behavior: "smooth" });
    setSlideIdx(clamped);
  };

  const activePhoto = filteredPhotos[slideIdx] ?? filteredPhotos[0];

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-surface text-fg-1">
      {/* 1. Hero Carousel (220px, scroll-snap) */}
      <div className="relative h-[220px] w-full shrink-0 bg-surface-2">
        {filteredPhotos.length > 0 ? (
          <div
            ref={carouselRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              const idx = Math.round(
                el.scrollLeft / Math.max(1, el.clientWidth)
              );
              setSlideIdx(idx);
            }}
            className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto"
          >
            {filteredPhotos.map((ph) => (
              <div
                key={ph.photoId}
                className="relative h-full w-full shrink-0 snap-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ph.url}
                  alt={ph.visualNote}
                  className="h-full w-full object-cover"
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center text-[13px] text-fg-3">
            <MapPin className="mb-1.5 h-5 w-5 text-fg-off" />
            <span>No photos tagged {activeTheme}</span>
          </div>
        )}

        {filteredPhotos.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => scrollToSlide(slideIdx - 1)}
              aria-label="Previous photo"
              className="absolute left-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs transition hover:bg-black/70"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollToSlide(slideIdx + 1)}
              aria-label="Next photo"
              className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs transition hover:bg-black/70"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/55 to-transparent" />
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to results"
          className="absolute left-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-surface/90 text-fg-1 shadow-e2 backdrop-blur-xs transition hover:bg-surface"
        >
          <ArrowLeft className="h-4.5 w-4.5" />
        </button>
        <button
          type="button"
          onClick={onToggleSave}
          aria-label={isSaved ? "Remove from saved" : "Save place"}
          className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full shadow-e2 backdrop-blur-xs transition ${
            isSaved
              ? "bg-primary text-on-primary"
              : "bg-surface/90 text-fg-1 hover:bg-surface"
          }`}
        >
          <Bookmark className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} />
        </button>

        {activePhoto && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 pb-3 pt-10 text-white">
            <div className="flex min-w-0 items-start gap-1.5 text-xs leading-4 text-white/95">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ember" />
              <span className="line-clamp-2">{activePhoto.visualNote}</span>
            </div>
            {filteredPhotos.length > 1 && (
              <span className="shrink-0 rounded-full bg-black/60 px-2 py-0.5 font-mono text-xs tabular-nums text-white">
                {Math.min(slideIdx + 1, filteredPhotos.length)} /{" "}
                {filteredPhotos.length}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 2. Title Block */}
      <div className="px-4 pt-4">
        <h2 className="text-[22px] font-normal leading-7 text-fg-1">
          {place.name}
        </h2>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-fg-3 tabular-nums">
          <span className="font-medium text-fg-1">
            {place.rating.toFixed(1)}
          </span>
          <FractionalStars rating={place.rating} size={14} />
          <span>({place.reviewCount.toLocaleString()})</span>
        </div>
        <div className="mt-1 text-[13px] text-fg-3">
          <span className="capitalize">{place.category}</span>
          <span> · </span>
          <span>{"$".repeat(place.priceLevel)}</span>
          <span> · </span>
          <span>{place.neighborhood}</span>
        </div>

        {/* N-Person Travel Summary & Breakdown */}
        {origins.length === 1 && byOrigin[origins[0].id] != null && (
          <div className="mt-1.5 flex items-center gap-1.5 text-[13px] text-fg-2 tabular-nums">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: originHex(0, isDark) }}
            />
            <span>
              {byOrigin[origins[0].id]} min {modeNoun(origins[0].mode)}
            </span>
          </div>
        )}

        {origins.length === 2 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-fg-2 tabular-nums">
            {origins.map((o, idx) => (
              <span key={o.id} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: originHex(idx, isDark) }}
                />
                {o.name?.trim() && (
                  <span className="font-medium text-fg-1">{o.name.trim()}</span>
                )}
                <span>
                  {byOrigin[o.id] ?? "?"} min {modeNoun(o.mode)}
                </span>
              </span>
            ))}
            {place.travelSpreadMinutes != null && (
              <span className="text-fg-3">
                ·{" "}
                {place.travelSpreadMinutes === 0
                  ? "equal trip"
                  : `${place.travelSpreadMinutes} min apart`}
              </span>
            )}
          </div>
        )}

        {origins.length >= 3 && place.minTravelMinutes != null && (
          <div className="mt-2.5 rounded-xl bg-surface-1 p-3">
            <div className="text-[13px] font-medium text-fg-1 tabular-nums">
              {place.minTravelMinutes}–{place.maxTravelMinutes} min ·{" "}
              {place.travelSpreadMinutes ?? 0} min spread
              {longestOrigin
                ? ` · longest: ${originDisplayName(longestOrigin)}`
                : ""}
            </div>
            <div className="mt-2 space-y-1.5">
              {origins.map((o, idx) => {
                const mins = byOrigin[o.id];
                const over = typeof mins === "number" && mins > o.minutes;
                const pct =
                  typeof mins === "number"
                    ? Math.min(100, Math.round((mins / Math.max(1, o.minutes)) * 100))
                    : 0;
                const chip = originChipCss(idx, isDark);
                return (
                  <div
                    key={o.id}
                    className="flex h-8 items-center gap-2 text-[13px] tabular-nums"
                  >
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                      style={{
                        backgroundColor: chip.backgroundColor,
                        color: chip.color,
                        border:
                          chip.borderWidth !== "0px"
                            ? `${chip.borderWidth} solid ${chip.borderColor}`
                            : undefined,
                      }}
                    >
                      {o.id}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-fg-2">
                      {o.name?.trim() ? (
                        <>
                          <span className="font-medium text-fg-1">
                            {o.name.trim()}
                          </span>
                          <span className="text-fg-3"> · {o.label}</span>
                        </>
                      ) : (
                        o.label
                      )}
                    </span>
                    <div className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-surface-3">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: over
                            ? "var(--er-warn)"
                            : originHex(idx, isDark),
                        }}
                      />
                    </div>
                    <span
                      className={`w-14 shrink-0 text-right font-medium ${
                        over ? "text-warn" : "text-fg-1"
                      }`}
                    >
                      {mins != null ? `${mins} min` : "—"}
                    </span>
                    <a
                      href={buildDirectionsUrl(o)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Directions from ${o.label}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-primary"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. Match Checklist */}
      <div className="mt-3 px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          <span
            className={`font-medium tabular-nums ${
              place.matchScore >= 85 ? "text-good" : "text-fg-2"
            }`}
          >
            {place.matchScore}% match
          </span>
          {customThemes.map((req) => {
            const met = placeThemesLower.has(req.toLowerCase());
            return (
              <span
                key={req}
                className={`inline-flex items-center gap-1 ${
                  met ? "text-fg-1" : "text-fg-3"
                }`}
              >
                {met ? (
                  <Check className="h-3.5 w-3.5 text-good" />
                ) : (
                  <Minus className="h-3.5 w-3.5 text-fg-off" />
                )}
                <span>{req}</span>
              </span>
            );
          })}
        </div>
      </div>

      {/* 4. Action Row (4 x 40px circles) */}
      <div className="mt-4 grid grid-cols-4 gap-2 border-y border-line px-4 py-3 text-center">
        <div className="relative flex flex-col items-center">
          {origins.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() => setDirMenuOpen((v) => !v)}
                className="flex flex-col items-center gap-1"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-on-primary transition hover:bg-primary-hover">
                  <Navigation className="h-4.5 w-4.5" />
                </span>
                <span className="text-xs font-medium text-primary">
                  Directions
                </span>
              </button>
              {dirMenuOpen && (
                <div className="er-float absolute left-0 top-16 z-30 max-h-[264px] w-60 overflow-y-auto rounded-xl p-1 text-left shadow-e3">
                  {origins.map((o, idx) => (
                    <a
                      key={o.id}
                      href={buildDirectionsUrl(o)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setDirMenuOpen(false)}
                      className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] text-fg-1 hover:bg-surface-1"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: originHex(idx, isDark) }}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {originFullLabel(o)}
                      </span>
                      <span className="shrink-0 text-xs text-fg-3 tabular-nums">
                        {byOrigin[o.id] ?? "?"}m
                      </span>
                    </a>
                  ))}
                  <div className="mt-1 border-t border-line pt-1">
                    <button
                      type="button"
                      onClick={handleCopyAllDirections}
                      className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-primary hover:bg-surface-1"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy all links</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <a
              href={buildDirectionsUrl(origins[0])}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-on-primary transition hover:bg-primary-hover">
                <Navigation className="h-4.5 w-4.5" />
              </span>
              <span className="text-xs font-medium text-primary">
                Directions
              </span>
            </a>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSave}
          className="flex flex-col items-center gap-1"
        >
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-full border transition ${
              isSaved
                ? "border-primary bg-primary-tint text-on-primary-tint"
                : "border-outline bg-surface text-primary hover:bg-surface-1"
            }`}
          >
            <Bookmark
              className={`h-4.5 w-4.5 ${isSaved ? "fill-current" : ""}`}
            />
          </span>
          <span className="text-xs font-medium text-primary">
            {isSaved ? "Saved" : "Save"}
          </span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="flex flex-col items-center gap-1"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-outline bg-surface text-primary transition hover:bg-surface-1">
            <Share2 className="h-4.5 w-4.5" />
          </span>
          <span className="text-xs font-medium text-primary">
            {origins.length > 1 ? "Invite" : "Share"}
          </span>
        </button>

        <a
          href={
            place.website ||
            `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${place.name} ${place.address}`
            )}`
          }
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-col items-center gap-1"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-outline bg-surface text-primary transition hover:bg-surface-1">
            {place.website ? (
              <Globe className="h-4.5 w-4.5" />
            ) : (
              <ExternalLink className="h-4.5 w-4.5" />
            )}
          </span>
          <span className="text-xs font-medium text-primary">
            {place.website ? "Website" : "Maps ↗"}
          </span>
        </a>
      </div>

      {/* 5. Sticky Theme Filter */}
      <div className="sticky top-0 z-10 border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur-xs">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setActiveTheme("All");
              setSlideIdx(0);
            }}
            className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-medium transition ${
              activeTheme === "All"
                ? "bg-primary-tint text-on-primary-tint"
                : "border border-outline bg-surface text-fg-2 hover:bg-surface-1"
            }`}
          >
            All
          </button>
          {allThemes.map(([themeName, count]) => {
            const disabled = count === 0;
            return (
              <button
                key={themeName}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setActiveTheme(themeName);
                  setSlideIdx(0);
                  carouselRef.current?.scrollTo({ left: 0 });
                }}
                className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-medium tabular-nums transition ${
                  activeTheme === themeName
                    ? "bg-primary-tint text-on-primary-tint"
                    : disabled
                      ? "cursor-not-allowed border border-line text-fg-off"
                      : "border border-outline bg-surface text-fg-2 hover:bg-surface-1"
                }`}
              >
                {themeName} {count > 0 ? count : ""}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-5 p-4">
        {/* 6. Ember Verdict Card (clean, zero dev stage/effort jargon) */}
        <div className="rounded-xl bg-surface-1 p-4">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ember-fg">
            <Sparkles className="h-3.5 w-3.5" />
            {place.deepDive ? "Why Muse Ember picked this" : "Ember summary"}
          </span>

          <p className="mt-2 text-sm leading-[22px] text-fg-1">
            {place.deepDive ? place.deepDive.whyItWins : place.summary}
          </p>

          {place.deepDive && (
            <div className="mt-3 space-y-2 border-t border-line pt-3 text-[13px] text-fg-2">
              {place.deepDive.fairnessNote && (
                <div className="flex items-start gap-2">
                  <Scale className="mt-0.5 h-4 w-4 shrink-0 text-fg-3" />
                  <span>{place.deepDive.fairnessNote}</span>
                </div>
              )}
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-fg-3" />
                <span>{place.deepDive.bestTimeToGo}</span>
              </div>
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-fg-3" />
                <span>{place.deepDive.tradeoff}</span>
              </div>
            </div>
          )}
        </div>

        {/* 7. Highlights & Good to Know */}
        <div className="space-y-3">
          {place.pros.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-fg-3">
                Highlights
              </div>
              <ul className="space-y-1.5 text-[13px] leading-[18px] text-fg-1">
                {place.pros.map((pro, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-good" />
                    <span>{pro}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {place.caveats.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-fg-3">
                Good to know
              </div>
              <ul className="space-y-1.5 text-[13px] leading-[18px] text-fg-2">
                {place.caveats.map((cav, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-fg-3" />
                    <span>{cav}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* 8. Reviews */}
        <div className="border-t border-line pt-4">
          <div className="mb-2 text-sm font-medium text-fg-1">
            Reviews ({filteredReviews.length})
          </div>
          {filteredReviews.length === 0 ? (
            <p className="text-[13px] text-fg-3">
              No review quotes tagged {activeTheme}.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {filteredReviews.map((rev) => {
                const initial = (rev.author || "R").slice(0, 1).toUpperCase();
                return (
                  <div key={rev.reviewId} className="py-3 first:pt-1">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-medium text-fg-2">
                        {initial}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-fg-1">
                          {rev.author || "Reviewer"}
                        </div>
                        {rev.rating && (
                          <div className="mt-0.5">
                            <FractionalStars rating={rev.rating} size={12} />
                          </div>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 text-[13px] leading-5 text-fg-2">
                      &ldquo;{rev.quote}&rdquo;
                    </p>
                    {rev.themes.length > 0 && (
                      <div className="mt-1.5 text-xs text-fg-3">
                        {rev.themes.join(" · ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 9. Info Rows */}
        <div className="divide-y divide-line border-t border-line pt-1">
          <button
            type="button"
            onClick={handleCopyAddress}
            className="flex min-h-12 w-full items-center gap-3 py-2 text-left text-sm text-fg-1 transition hover:bg-surface-1"
            title="Click to copy address"
          >
            <MapPin className="h-5 w-5 shrink-0 text-primary" />
            <span>{place.address}</span>
          </button>

          <div className="flex min-h-12 items-center gap-3 py-2 text-sm text-fg-2">
            <Clock className="h-5 w-5 shrink-0 text-primary" />
            <span>{place.hours}</span>
          </div>

          {place.website && (
            <a
              href={place.website}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 items-center gap-3 py-2 text-sm text-primary hover:underline"
            >
              <Globe className="h-5 w-5 shrink-0" />
              <span className="truncate">{place.website}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
