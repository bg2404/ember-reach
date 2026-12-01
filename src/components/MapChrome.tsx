"use client";

import React, { useState } from "react";
import { Crosshair, Layers, Minus, Plus, Search, X } from "lucide-react";
import type { IsochroneResponse, OriginPin } from "@/lib/types";
import { originDisplayName, originHex } from "@/lib/origins";

export interface MapTypeOption {
  id: string;
  label: string;
  isImagery?: boolean;
}

interface MapChromeProps {
  origins: OriginPin[];
  isochrone: IsochroneResponse | null;
  placing: string | null;
  stale: boolean;
  isRunning: boolean;
  theme: "light" | "dark";
  devMode?: boolean;
  mapTypes: MapTypeOption[];
  activeMapType: string;
  onSelectMapType: (id: string) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitZone: () => void;
  onSearchArea: () => void;
  onCancelPlacing: () => void;
}

function modeText(mode: OriginPin["mode"]): string {
  if (mode === "pedestrian") return "walk";
  if (mode === "bicycle") return "bike";
  return "drive";
}

export function MapChrome({
  origins,
  isochrone,
  placing,
  stale,
  isRunning,
  theme,
  devMode = false,
  mapTypes,
  activeMapType,
  onSelectMapType,
  onZoomIn,
  onZoomOut,
  onFitZone,
  onSearchArea,
  onCancelPlacing,
}: MapChromeProps) {
  const [layersOpen, setLayersOpen] = useState(false);

  const isDark = theme === "dark";
  const count = origins.length;
  const hasFull = isochrone?.hasFullOverlap ?? true;
  const hasPartial = Boolean(!hasFull && isochrone?.partialZone);
  const missing = isochrone?.missingOriginIds ?? [];
  const nameById = (id: string) => {
    const found = origins.find((o) => o.id === id);
    return found ? originDisplayName(found) : id;
  };
  const isFallback = devMode && isochrone?.provider === "fallback";
  const showLayers = mapTypes.length >= 2;

  return (
    <>
      {/* Centered Context Pill Slot (top: 64px) */}
      {(placing || (stale && !isRunning)) && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-10 flex justify-center px-4">
          {placing ? (
            <div className="er-float pointer-events-auto flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-medium text-fg-1">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: originHex(placing, isDark) }}
              />
              <span>Click the map to set {nameById(placing)}</span>
              <span className="text-fg-3">· Esc</span>
              <button
                type="button"
                onClick={onCancelPlacing}
                aria-label="Cancel placing pin"
                className="ml-1 flex h-6 w-6 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg-1"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSearchArea}
              className="er-float pointer-events-auto flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-medium text-primary transition hover:bg-surface-1"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Update results</span>
            </button>
          )}
        </div>
      )}

      {/* Bottom-Left: Layers Tile (Google Map/Satellite) + Semantic Legend */}
      <div className="pointer-events-none absolute bottom-10 left-4 z-10 flex items-end gap-2">
        {showLayers && (
          <div className="pointer-events-auto relative">
            {layersOpen && (
              <div className="er-float mb-2 flex gap-1.5 rounded-xl p-1.5">
                {mapTypes.map((mt) => {
                  const selected = mt.id === activeMapType;
                  return (
                    <button
                      key={mt.id}
                      type="button"
                      onClick={() => {
                        onSelectMapType(mt.id);
                        setLayersOpen(false);
                      }}
                      className={`flex h-9 items-center rounded-lg px-3 text-[13px] font-medium transition ${
                        selected
                          ? "bg-primary-tint text-on-primary-tint"
                          : "text-fg-2 hover:bg-surface-2"
                      }`}
                    >
                      {mt.label}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setLayersOpen((v) => !v)}
              className="er-float flex h-14 w-14 flex-col items-center justify-center rounded-xl text-fg-1 transition hover:bg-surface-1"
              aria-label="Map layers"
              title="Map layers"
            >
              <Layers className="h-5 w-5 text-primary" />
              <span className="mt-0.5 text-xs font-medium text-fg-2">
                Layers
              </span>
            </button>
          </div>
        )}

        {/* Semantic Legend */}
        {isochrone && origins.length > 0 && (
          <div className="er-float pointer-events-auto flex h-8 max-w-[340px] items-center gap-2.5 truncate rounded-full px-3 text-xs font-medium text-fg-2 tabular-nums">
            <span className="er-legend-full inline-flex items-center gap-2.5 truncate">
              {count === 1 ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: originHex(0, isDark) }}
                  />
                  <span>
                    {origins[0].minutes} min {modeText(origins[0].mode)}
                  </span>
                </span>
              ) : count === 2 ? (
                <>
                  {origins.map((o, idx) => (
                    <span
                      key={o.id}
                      className="inline-flex items-center gap-1"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: originHex(idx, isDark) }}
                      />
                      <span className="inline-flex items-center gap-1">
                        <span className="max-w-[68px] truncate">
                          {originDisplayName(o)}
                        </span>
                        <span className="shrink-0">{o.minutes}m</span>
                      </span>
                    </span>
                  ))}
                  {hasFull ? (
                    <span className="inline-flex items-center gap-1 text-zone">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-zone" />
                      <span>Fair zone</span>
                    </span>
                  ) : (
                    <span className="text-bad">No shared zone</span>
                  )}
                </>
              ) : (
                <>
                  <span className="inline-flex items-center -space-x-1">
                    {origins.slice(0, 5).map((o, idx) => (
                      <span
                        key={o.id}
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-surface"
                        style={{ backgroundColor: originHex(idx, isDark) }}
                      />
                    ))}
                  </span>
                  <span>{count} people</span>
                  {hasFull ? (
                    <span className="inline-flex items-center gap-1 text-zone">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-zone" />
                      <span>Fair zone</span>
                    </span>
                  ) : hasPartial ? (
                    <span className="inline-flex items-center gap-1 text-warn">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-warn" />
                      <span>
                        {isochrone.overlapCount} of {count} ·{" "}
                        {missing.map(nameById).join(", ")} out
                      </span>
                    </span>
                  ) : (
                    <span className="text-bad">No shared zone</span>
                  )}
                </>
              )}
              {isFallback && <span className="text-warn">· approx</span>}
            </span>

            {/* Compact legend below 720px stage width */}
            <span className="er-legend-compact hidden items-center gap-1.5">
              <span className="inline-flex items-center -space-x-1">
                {origins.slice(0, 4).map((o, idx) => (
                  <span
                    key={o.id}
                    className="h-2.5 w-2.5 rounded-full ring-1 ring-surface"
                    style={{ backgroundColor: originHex(idx, isDark) }}
                  />
                ))}
              </span>
              {count > 1 && (
                <span
                  className={`h-2.5 w-2.5 rounded-[2px] ${
                    hasFull ? "bg-zone" : hasPartial ? "bg-warn" : "bg-bad"
                  }`}
                />
              )}
            </span>
          </div>
        )}
      </div>

      {/* Bottom-Right: Fit-to-Zone + Shared Zoom Controls */}
      <div className="pointer-events-none absolute bottom-10 right-4 z-10 flex flex-col items-end gap-2">
        {isochrone && (
          <button
            type="button"
            onClick={onFitZone}
            aria-label="Fit map to reachability zone"
            title="Fit to reachability zone"
            className="er-float pointer-events-auto flex h-10 w-10 items-center justify-center rounded-xl text-fg-2 transition hover:bg-surface-1 hover:text-fg-1"
          >
            <Crosshair className="h-4.5 w-4.5" />
          </button>
        )}

        <div className="er-float pointer-events-auto flex flex-col overflow-hidden rounded-xl">
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in"
            className="flex h-10 w-10 items-center justify-center border-b border-line text-fg-2 transition hover:bg-surface-1 hover:text-fg-1"
          >
            <Plus className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out"
            className="flex h-10 w-10 items-center justify-center text-fg-2 transition hover:bg-surface-1 hover:text-fg-1"
          >
            <Minus className="h-4.5 w-4.5" />
          </button>
        </div>
      </div>
    </>
  );
}
