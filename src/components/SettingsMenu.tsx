"use client";

import React, { useEffect, useRef } from "react";
import { Eye, HardDrive, KeyRound, Layers, Moon, Sun } from "lucide-react";
import type { DataSourceMode } from "@/lib/types";

interface SettingsMenuProps {
  open: boolean;
  onClose: () => void;
  theme: "light" | "dark";
  onThemeChange: (next: "light" | "dark") => void;
  hasActiveKey: boolean;
  hasGooglePlacesKey: boolean;
  dataSource: DataSourceMode;
  onDataSourceChange: (next: DataSourceMode) => void;
  includeVision: boolean;
  onIncludeVisionChange: (next: boolean) => void;
  useLocalCache: boolean;
  onUseLocalCacheChange: (next: boolean) => void;
  onOpenApiKeyModal: () => void;
}

export function SettingsMenu({
  open,
  onClose,
  theme,
  onThemeChange,
  hasActiveKey,
  hasGooglePlacesKey,
  dataSource,
  onDataSourceChange,
  includeVision,
  onIncludeVisionChange,
  useLocalCache,
  onUseLocalCacheChange,
  onOpenApiKeyModal,
}: SettingsMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      className="er-float absolute right-0 top-12 z-30 w-[300px] space-y-4 rounded-xl p-4 shadow-e3"
    >
      {/* Appearance */}
      <div>
        <div className="mb-2 text-xs font-medium text-fg-3">Appearance</div>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1">
          <button
            type="button"
            onClick={() => onThemeChange("light")}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition ${
              theme === "light"
                ? "bg-primary-tint text-on-primary-tint"
                : "text-fg-2 hover:text-fg-1"
            }`}
          >
            <Sun className="h-4 w-4" />
            Light
          </button>
          <button
            type="button"
            onClick={() => onThemeChange("dark")}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition ${
              theme === "dark"
                ? "bg-primary-tint text-on-primary-tint"
                : "text-fg-2 hover:text-fg-1"
            }`}
          >
            <Moon className="h-4 w-4" />
            Dark
          </button>
        </div>
      </div>

      {/* Places Data Source */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-3">
          <Layers className="h-3.5 w-3.5" />
          <span>Places data</span>
        </div>
        <div className="space-y-1">
          {(
            [
              {
                id: "google-live" as const,
                label: "Live Google Places",
                sub: hasGooglePlacesKey
                  ? "Worldwide · real photos & reviews"
                  : "Requires GOOGLE_MAPS_API_KEY",
              },
              {
                id: "sf-curated" as const,
                label: "Miami Showcase",
                sub: "128 curated Greater Miami & South FL venues (zero key)",
              },
            ]
          ).map((opt) => {
            const unavailable =
              opt.id === "google-live" && !hasGooglePlacesKey;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={unavailable}
                onClick={() => onDataSourceChange(opt.id)}
                className={`flex w-full flex-col rounded-lg px-3 py-2 text-left transition ${
                  unavailable
                    ? "cursor-not-allowed opacity-50"
                    : dataSource === opt.id
                      ? "bg-primary-tint text-on-primary-tint"
                      : "text-fg-1 hover:bg-surface-2"
                }`}
              >
                <span className="text-[13px] font-medium">{opt.label}</span>
                <span className="text-xs text-fg-3">{opt.sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Muse Ember Controls */}
      <div className="space-y-2.5 border-t border-line pt-3">
        <label className="flex cursor-pointer items-center justify-between text-[13px] text-fg-1">
          <span className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-fg-3" />
            <span>512px photo vision</span>
          </span>
          <input
            type="checkbox"
            checked={includeVision}
            onChange={(e) => onIncludeVisionChange(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between text-[13px] text-fg-1">
          <span className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-fg-3" />
            <span>Local disk cache ($0 repeat)</span>
          </span>
          <input
            type="checkbox"
            checked={useLocalCache}
            onChange={(e) => onUseLocalCacheChange(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
        </label>
      </div>

      {/* API Key */}
      <div className="border-t border-line pt-3">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenApiKeyModal();
          }}
          className="flex h-10 w-full items-center justify-between rounded-lg bg-surface-1 px-3 text-[13px] font-medium text-fg-1 transition hover:bg-surface-2"
        >
          <span className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-fg-3" />
            <span>Meta API key</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-fg-3">
            <span
              className={`h-2 w-2 rounded-full ${
                hasActiveKey ? "bg-good" : "bg-warn"
              }`}
            />
            {hasActiveKey ? "Live" : "Add key"}
          </span>
        </button>
      </div>
    </div>
  );
}
