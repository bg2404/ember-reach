"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bike,
  Car,
  ChevronDown,
  Clock,
  Flame,
  Footprints,
  LocateFixed,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import type {
  AnalyzedPlace,
  AutocompleteSuggestion,
  OriginPin,
  PresetScenario,
  TravelMode,
} from "@/lib/types";
import {
  MAX_ORIGINS,
  originChipCss,
  originDisplayName,
  originHex,
} from "@/lib/origins";
import { searchLocalBayAreaIndex } from "@/lib/data/local-places-index";

interface ReachBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  customThemes: string[];
  onCustomThemesChange: (themes: string[]) => void;
  presets: PresetScenario[];
  onApplyPreset: (preset: PresetScenario) => void;
  origins: OriginPin[];
  missingOriginIds: string[];
  onChangeOrigins: (next: OriginPin[], triggerReach?: boolean) => void;
  placing: string | null;
  onArmPlacing: (originId: string | null) => void;
  onSubmitSearch: () => void;
  isRunning: boolean;
  theme: "light" | "dark";
  currentPlaces: AnalyzedPlace[];
  onSelectVenueDirect: (placeId: string) => void;
  collapsedScrollTrigger?: number;
}

const MODES: Array<{ id: TravelMode; label: string; icon: React.ReactNode }> = [
  { id: "pedestrian", label: "Walk", icon: <Footprints className="h-4 w-4" /> },
  { id: "bicycle", label: "Bike", icon: <Bike className="h-4 w-4" /> },
  { id: "auto", label: "Drive", icon: <Car className="h-4 w-4" /> },
];

const VIBE_SUGGESTIONS = [
  "Quiet coffee shop with outlets and fast Wi-Fi for laptop work",
  "Cozy wine bar with heated patio and easy conversation",
  "Sunny dog-friendly bakery with great pastries and outdoor seating",
  "Lively group dinner with large tables and outdoor space",
  "Intimate date-night restaurant with warm lighting and cocktails",
  "Peaceful sunlit cafe open late with good seating",
  "Casual lunch spot with fast service and patio tables",
  "Craft cocktail bar with low noise for catching up",
];

function modeShortIcon(mode: TravelMode) {
  if (mode === "pedestrian") return <Footprints className="h-3.5 w-3.5" />;
  if (mode === "bicycle") return <Bike className="h-3.5 w-3.5" />;
  return <Car className="h-3.5 w-3.5" />;
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface RecentOrigin {
  id: string;
  label: string;
  secondaryText: string;
  lat: number;
  lng: number;
}

const RECENTS_KEY = "emberreach-recent-origins";

function loadRecents(): RecentOrigin[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecent(item: RecentOrigin) {
  try {
    const cur = loadRecents().filter((r) => r.label !== item.label);
    const next = [item, ...cur].slice(0, 5);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

interface ModeTimePopoverProps {
  pin: OriginPin;
  anchorRect: DOMRect;
  accentHex: string;
  onChange: (next: OriginPin) => void;
  onClose: () => void;
}

function ModeTimePopover({
  pin,
  anchorRect,
  accentHex,
  onChange,
  onClose,
}: ModeTimePopoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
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
  }, [onClose]);

  const top = Math.min(anchorRect.bottom + 6, window.innerHeight - 230);
  const left = Math.max(12, Math.min(anchorRect.right - 280, window.innerWidth - 296));

  return (
    <div
      ref={ref}
      style={{ position: "fixed", top, left }}
      className="er-float z-40 w-[280px] space-y-4 rounded-xl p-4 shadow-e3"
    >
      <div>
        <div className="mb-1.5 text-xs font-medium text-fg-3">Travel mode</div>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-2 p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange({ ...pin, mode: m.id })}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition ${
                pin.mode === m.id
                  ? "bg-primary-tint text-on-primary-tint"
                  : "text-fg-2 hover:text-fg-1"
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-fg-3">Travel time</span>
          <span className="text-[22px] font-normal leading-7 text-fg-1 tabular-nums">
            {pin.minutes} min
          </span>
        </div>
        <input
          type="range"
          min={5}
          max={45}
          step={1}
          value={pin.minutes}
          onChange={(e) => onChange({ ...pin, minutes: Number(e.target.value) })}
          style={{ accentColor: accentHex }}
          className="mt-2 w-full cursor-pointer"
        />
        <div className="mt-1 flex justify-between text-xs text-fg-3 tabular-nums">
          <span>5</span>
          <span>15</span>
          <span>30</span>
          <span>45</span>
        </div>
      </div>
    </div>
  );
}

interface OriginComboboxRowProps {
  pin: OriginPin;
  index: number;
  total: number;
  isDark: boolean;
  isPlacing: boolean;
  isExcluded: boolean;
  autoFocusEmpty?: boolean;
  biasLat: number;
  biasLng: number;
  onCommitOrigin: (next: OriginPin) => void;
  onRenameOrigin: (name: string) => void;
  onRemove?: () => void;
  onArmPlacing: () => void;
  onCancelEmpty?: () => void;
}

function OriginComboboxRow({
  pin,
  index,
  total,
  isDark,
  isPlacing,
  isExcluded,
  autoFocusEmpty,
  biasLat,
  biasLng,
  onCommitOrigin,
  onRenameOrigin,
  onRemove,
  onArmPlacing,
  onCancelEmpty,
}: OriginComboboxRowProps) {
  const [text, setText] = useState(pin.label);
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [modeAnchor, setModeAnchor] = useState<DOMRect | null>(null);
  const [dropdownRect, setDropdownRect] = useState<DOMRect | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const genRef = useRef(0);
  const sessionTokenRef = useRef<string>(makeUuid());

  // Keep input synced when parent updates pin (e.g. preset or map click)
  useEffect(() => {
    if (!focused) {
      setText(pin.label);
    }
  }, [pin.label, focused]);

  useEffect(() => {
    if (autoFocusEmpty && !pin.label) {
      inputRef.current?.focus();
    }
  }, [autoFocusEmpty, pin.label]);

  const updateDropdownAnchor = () => {
    const r = rowRef.current?.getBoundingClientRect();
    if (r) setDropdownRect(r);
  };

  // Fetch debounced autocomplete suggestions with generation guard & AbortController
  const runTypeahead = (val: string) => {
    genRef.current += 1;
    const myGen = genRef.current;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();

    const trimmed = val.trim();
    if (!trimmed) {
      setSuggestions([]);
      setLoadingRemote(false);
      setActiveIdx(-1);
      return;
    }

    // 1. Instant local Bay Area matches on every keystroke (zero latency!)
    const localHits = searchLocalBayAreaIndex(trimmed, 5);
    setSuggestions(localHits);
    setActiveIdx(localHits.length > 0 ? 0 : -1);

    // 2. Debounced 180ms remote Google Places Autocomplete
    if (trimmed.length >= 2) {
      setLoadingRemote(true);
      const token = sessionTokenRef.current;
      debounceRef.current = setTimeout(async () => {
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const res = await fetch("/api/autocomplete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              input: trimmed,
              sessionToken: token,
              biasLat,
              biasLng,
            }),
            signal: controller.signal,
          });
          if (!res.ok) throw new Error("autocomplete failed");
          const data = (await res.json()) as {
            suggestions?: AutocompleteSuggestion[];
          };
          if (genRef.current !== myGen || controller.signal.aborted) return;

          const remote = data.suggestions ?? [];
          if (remote.length > 0) {
            // Prefer Google predictions when available, deduping local hits
            const seen = new Set(remote.map((r) => r.label.toLowerCase()));
            const merged = [
              ...remote,
              ...localHits.filter((l) => !seen.has(l.label.toLowerCase())),
            ].slice(0, 5);
            setSuggestions(merged);
            setActiveIdx(0);
          }
        } catch {
          // Local results remain visible cleanly
        } finally {
          if (genRef.current === myGen) {
            setLoadingRemote(false);
          }
        }
      }, 180);
    } else {
      setLoadingRemote(false);
    }
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const commitSuggestion = async (item: AutocompleteSuggestion) => {
    const myGen = ++genRef.current;
    abortRef.current?.abort();
    setFocused(false);
    setSuggestions([]);
    setLoadingRemote(false);

    if (typeof item.lat === "number" && typeof item.lng === "number") {
      setText(item.label);
      saveRecent({
        id: item.id,
        label: item.label,
        secondaryText: item.secondaryText,
        lat: item.lat,
        lng: item.lng,
      });
      onCommitOrigin({ ...pin, label: item.label, lat: item.lat, lng: item.lng });
      sessionTokenRef.current = makeUuid();
      return;
    }

    if (item.placeId) {
      setText(item.label);
      const token = sessionTokenRef.current;
      sessionTokenRef.current = makeUuid();
      try {
        const res = await fetch("/api/place-details", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            placeId: item.placeId,
            sessionToken: token,
            fallbackLabel: item.label,
          }),
        });
        if (!res.ok) return;
        const resolved = (await res.json()) as {
          label: string;
          address: string;
          lat: number;
          lng: number;
        };
        if (genRef.current !== myGen) return;
        setText(resolved.label);
        saveRecent({
          id: item.id,
          label: resolved.label,
          secondaryText: resolved.address || item.secondaryText,
          lat: resolved.lat,
          lng: resolved.lng,
        });
        onCommitOrigin({
          ...pin,
          label: resolved.label,
          lat: resolved.lat,
          lng: resolved.lng,
        });
      } catch {
        // restore previous label on failure
        setText(pin.label);
      }
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    setFocused(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setText("My location");
        onCommitOrigin({ ...pin, label: "My location", lat, lng });
      },
      () => {}
    );
  };

  const recents = useMemo(() => (focused ? loadRecents() : []), [focused]);
  const chipCss = originChipCss(index, isDark);
  const accentHex = originHex(index, isDark);

  const showDropdown = focused && dropdownRect != null;
  const trimmed = text.trim();

  const listItems: AutocompleteSuggestion[] = trimmed
    ? suggestions
    : recents.map((r) => ({
        id: r.id,
        label: r.label,
        secondaryText: r.secondaryText,
        source: "local",
        lat: r.lat,
        lng: r.lng,
      }));

  return (
    <div
      ref={rowRef}
      className={`relative flex h-11 items-center gap-2 rounded-lg px-1 transition ${
        isExcluded ? "ring-1 ring-warn" : ""
      }`}
    >
      {/* Origin Color Glyph */}
      {total === 1 ? (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center">
          <span
            className="h-3 w-3 rounded-full ring-4 ring-primary-tint"
            style={{ backgroundColor: accentHex }}
          />
        </span>
      ) : (
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
          style={{
            backgroundColor: chipCss.backgroundColor,
            color: chipCss.color,
            border:
              chipCss.borderWidth !== "0px"
                ? `${chipCss.borderWidth} solid ${chipCss.borderColor}`
                : undefined,
          }}
        >
          {pin.id}
        </span>
      )}

      {/* Inline Person Name Input */}
      <input
        type="text"
        value={pin.name ?? ""}
        maxLength={24}
        aria-label={`Name for person ${pin.id}`}
        placeholder="Name"
        onChange={(e) => onRenameOrigin(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.currentTarget.blur();
          }
        }}
        className="h-8 w-[64px] shrink-0 rounded-md bg-transparent px-1.5 text-[13px] font-medium text-fg-1 placeholder:font-normal placeholder:text-fg-off transition-[width,background-color] hover:bg-surface-1 focus:w-[86px] focus:bg-surface-1 focus:outline-none focus:ring-1 focus:ring-primary/50"
      />

      {/* Inline Typeahead Combobox Input */}
      <div className="relative min-w-0 flex-1">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          aria-label={`Location for ${originDisplayName(pin)}`}
          value={isPlacing ? "Click the map…" : text}
          onFocus={(e) => {
            setFocused(true);
            updateDropdownAnchor();
            if (!isPlacing) {
              e.currentTarget.select();
              if (text.trim()) runTypeahead(text);
            }
          }}
          onBlur={() => {
            setFocused(false);
            if (!text.trim() && !pin.label && onCancelEmpty) {
              onCancelEmpty();
            } else {
              setText(pin.label);
            }
          }}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            updateDropdownAnchor();
            runTypeahead(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              if (listItems.length > 0) {
                setActiveIdx((i) => (i + 1) % listItems.length);
              }
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              if (listItems.length > 0) {
                setActiveIdx((i) => (i <= 0 ? listItems.length - 1 : i - 1));
              }
            } else if (e.key === "Enter") {
              e.preventDefault();
              const chosen = listItems[activeIdx] ?? listItems[0];
              if (chosen) {
                commitSuggestion(chosen);
              } else if (trimmed.length >= 2) {
                // Explicit Enter geocode fallback for obscure worldwide addresses
                fetch("/api/geocode", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ query: trimmed }),
                })
                  .then((r) => r.json())
                  .then((d) => {
                    const hit = d?.results?.[0];
                    if (hit) {
                      commitSuggestion({
                        id: `geo-${hit.lat}-${hit.lng}`,
                        label: hit.label,
                        secondaryText: hit.address,
                        source: "local",
                        lat: hit.lat,
                        lng: hit.lng,
                      });
                    }
                  })
                  .catch(() => {});
              }
            } else if (e.key === "Escape") {
              e.stopPropagation();
              setFocused(false);
              if (!pin.label && onCancelEmpty) {
                onCancelEmpty();
              } else {
                setText(pin.label);
              }
              inputRef.current?.blur();
            }
          }}
          placeholder="Search starting location…"
          className={`h-9 w-full rounded-lg px-2 text-sm text-fg-1 placeholder:text-fg-off focus:bg-surface-1 focus:outline-none ${
            isPlacing ? "bg-primary-tint font-medium text-on-primary-tint" : "bg-transparent hover:bg-surface-1"
          }`}
        />
        {loadingRemote && focused && (
          <div className="absolute inset-x-2 bottom-0 h-[2px] animate-pulse rounded-full bg-primary" />
        )}
      </div>

      {/* Mode + Minutes Chip */}
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setModeAnchor(modeAnchor ? null : r);
        }}
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-outline bg-surface px-2.5 text-[13px] font-medium text-fg-2 tabular-nums transition hover:bg-surface-1"
      >
        {modeShortIcon(pin.mode)}
        <span>{pin.minutes}m</span>
        <ChevronDown className="h-3.5 w-3.5 text-fg-3" />
      </button>

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove person ${pin.id}`}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg-1"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      {/* Fixed-Position Autocomplete Dropdown (never clipped by scroll container) */}
      {showDropdown && dropdownRect && (
        <div
          role="listbox"
          style={{
            position: "fixed",
            top: dropdownRect.bottom + 4,
            left: dropdownRect.left,
            width: Math.max(300, dropdownRect.width),
          }}
          className="er-float z-40 overflow-hidden rounded-xl py-1 shadow-e3"
        >
          {!trimmed && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleUseMyLocation}
              className="flex h-11 w-full items-center gap-3 px-3 text-left text-sm text-fg-1 hover:bg-surface-1"
            >
              <LocateFixed className="h-4.5 w-4.5 shrink-0 text-primary" />
              <span>Use my location</span>
            </button>
          )}

          {listItems.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === activeIdx}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => commitSuggestion(item)}
              className={`flex h-12 w-full items-center gap-3 px-3 text-left transition ${
                idx === activeIdx ? "bg-surface-1" : "hover:bg-surface-1"
              }`}
            >
              {!trimmed ? (
                <Clock className="h-4.5 w-4.5 shrink-0 text-fg-3" />
              ) : item.source === "local" && item.id.startsWith("local-") ? (
                <Store className="h-4.5 w-4.5 shrink-0 text-fg-3" />
              ) : (
                <MapPin className="h-4.5 w-4.5 shrink-0 text-fg-3" />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-fg-1">
                  {item.label}
                </div>
                {item.secondaryText && (
                  <div className="truncate text-xs text-fg-3">
                    {item.secondaryText}
                  </div>
                )}
              </div>
            </button>
          ))}

          {trimmed && listItems.length === 0 && !loadingRemote && (
            <div className="px-3 py-2.5 text-[13px] text-fg-3">
              No matches for &ldquo;{trimmed}&rdquo; — press Enter to search
              globally
            </div>
          )}

          <div className="border-t border-line">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setFocused(false);
                onArmPlacing();
              }}
              className="flex h-11 w-full items-center gap-3 px-3 text-left text-[13px] font-medium text-primary hover:bg-surface-1"
            >
              <MapPin className="h-4.5 w-4.5 shrink-0" />
              <span>Pick on map</span>
            </button>
          </div>
        </div>
      )}

      {/* Fixed-Position Travel Mode & Time Popover */}
      {modeAnchor && (
        <ModeTimePopover
          pin={pin}
          anchorRect={modeAnchor}
          accentHex={accentHex}
          onChange={onCommitOrigin}
          onClose={() => setModeAnchor(null)}
        />
      )}
    </div>
  );
}

export function ReachBar({
  query,
  onQueryChange,
  customThemes,
  onCustomThemesChange,
  presets,
  onApplyPreset,
  origins,
  missingOriginIds,
  onChangeOrigins,
  placing,
  onArmPlacing,
  onSubmitSearch,
  isRunning,
  theme,
  currentPlaces,
  onSelectVenueDirect,
}: ReachBarProps) {
  const [omniFocused, setOmniFocused] = useState(false);
  const [themeDraft, setThemeDraft] = useState("");
  const [stackExpanded, setStackExpanded] = useState(false);
  const [pendingNewId, setPendingNewId] = useState<string | null>(null);
  const omniRef = useRef<HTMLDivElement | null>(null);

  const isDark = theme === "dark";
  const missingSet = useMemo(() => new Set(missingOriginIds), [missingOriginIds]);

  // Auto-expand stack when adding a person, placing a pin, or when someone is excluded
  useEffect(() => {
    if (placing || pendingNewId || missingOriginIds.length > 0) {
      setStackExpanded(true);
    }
  }, [placing, pendingNewId, missingOriginIds.length]);

  useEffect(() => {
    if (!omniFocused) return;
    const onDown = (e: MouseEvent) => {
      if (omniRef.current && !omniRef.current.contains(e.target as Node)) {
        setOmniFocused(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOmniFocused(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [omniFocused]);

  const addTheme = () => {
    const clean = themeDraft.trim();
    if (!clean || customThemes.includes(clean)) return;
    onCustomThemesChange([...customThemes, clean]);
    setThemeDraft("");
  };

  const addPerson = () => {
    if (origins.length >= MAX_ORIGINS) return;
    const nextLetter = String.fromCharCode(65 + origins.length);
    const refPin = origins[0];
    const blank: OriginPin = {
      id: nextLetter,
      label: "",
      lat: refPin?.lat ?? 37.7749,
      lng: refPin?.lng ?? -122.4194,
      mode: refPin?.mode ?? "pedestrian",
      minutes: refPin?.minutes ?? 15,
      reverse: false,
    };
    setPendingNewId(nextLetter);
    setStackExpanded(true);
    // Do NOT trigger isochrone until a location is actually chosen
    onChangeOrigins([...origins, blank], false);
  };

  const updateOriginAt = (idx: number, nextPin: OriginPin) => {
    const copy = origins.map((o, i) => (i === idx ? nextPin : o));
    if (nextPin.id === pendingNewId && nextPin.label.trim()) {
      setPendingNewId(null);
    }
    const allHaveLabels = copy.every((o) => o.label.trim().length > 0);
    onChangeOrigins(copy, allHaveLabels);
  };

  const renameOriginAt = (idx: number, rawName: string) => {
    const copy = origins.map((o, i) =>
      i === idx ? { ...o, name: rawName } : o
    );
    // Instant local rename — does not re-fetch isochrone or mark results stale
    onChangeOrigins(copy, false);
  };

  const removeOriginAt = (idx: number) => {
    if (origins.length <= 1) return;
    const removed = origins[idx];
    if (removed.id === pendingNewId) setPendingNewId(null);
    if (placing === removed.id) onArmPlacing(null);
    const remaining = origins
      .filter((_, i) => i !== idx)
      .map((o, i) => ({ ...o, id: String.fromCharCode(65 + i) }));
    onChangeOrigins(remaining, true);
  };

  const applyAllModeAndTime = (mode: TravelMode, minutes: number) => {
    const next = origins.map((o) => ({ ...o, mode, minutes }));
    onChangeOrigins(next, true);
  };

  // Omnibox typeahead suggestions (vibe completions + matching current venues)
  const omniMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { vibes: [] as string[], venues: [] as AnalyzedPlace[] };
    const vibes = VIBE_SUGGESTIONS.filter((v) =>
      v.toLowerCase().includes(q)
    ).slice(0, 3);
    const venues = currentPlaces
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.neighborhood.toLowerCase().includes(q)
      )
      .slice(0, 2);
    return { vibes, venues };
  }, [query, currentPlaces]);

  const allNamed = origins.every((o) => o.label.trim().length > 0);
  const showCollapsedSummary = origins.length >= 4 && allNamed && !stackExpanded;

  const minMin = Math.min(...origins.map((o) => o.minutes));
  const maxMin = Math.max(...origins.map((o) => o.minutes));
  const biasPin = origins[0] ?? { lat: 37.7749, lng: -122.4194 };

  return (
    <div className="relative">
      {/* Real <input> Omnibox (48px pill) */}
      <div className="px-4 pt-3" ref={omniRef}>
        <div className="relative">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOmniFocused(false);
              if (origins.length >= 4) setStackExpanded(false);
              onSubmitSearch();
            }}
            className="er-float flex h-12 items-center rounded-full pl-3.5 pr-1"
          >
            <Flame
              className="mr-2.5 h-6 w-6 shrink-0 text-ember"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onFocus={() => setOmniFocused(true)}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search vibe, Wi-Fi, patio, noise…"
              className="min-w-0 flex-1 bg-transparent text-[15px] leading-5 text-fg-1 placeholder:text-fg-3 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange("")}
                aria-label="Clear query"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg-1"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
            <button
              type="submit"
              disabled={isRunning}
              aria-label="Search reachable places"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-primary transition hover:bg-surface-2 disabled:opacity-60"
            >
              <Search className={`h-5 w-5 ${isRunning ? "animate-pulse" : ""}`} />
            </button>
          </form>

          {/* Omnibox Typeahead Dropdown */}
          {omniFocused && (
            <div className="er-float absolute inset-x-0 top-14 z-30 overflow-hidden rounded-2xl shadow-e3">
              {!query.trim() ? (
                <div className="p-2">
                  <div className="px-2 py-1 text-xs font-medium text-fg-3">
                    Try a scenario
                  </div>
                  {presets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setOmniFocused(false);
                        onApplyPreset(preset);
                      }}
                      className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-surface-1"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-2">
                        <Sparkles className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-fg-1">
                          {preset.title}
                        </div>
                        <div className="truncate text-xs text-fg-3">
                          {preset.subtitle}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-1.5">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setOmniFocused(false);
                      onSubmitSearch();
                    }}
                    className="flex h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm font-medium text-fg-1 hover:bg-surface-1"
                  >
                    <Search className="h-4 w-4 shrink-0 text-primary" />
                    <span className="truncate">
                      Search &ldquo;{query.trim()}&rdquo;
                    </span>
                  </button>

                  {omniMatches.vibes.map((vibe) => (
                    <button
                      key={vibe}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onQueryChange(vibe);
                        setOmniFocused(false);
                        onSubmitSearch();
                      }}
                      className="flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13px] text-fg-2 hover:bg-surface-1"
                    >
                      <Sparkles className="h-4 w-4 shrink-0 text-ember" />
                      <span className="truncate">{vibe}</span>
                    </button>
                  ))}

                  {omniMatches.venues.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setOmniFocused(false);
                        onSelectVenueDirect(v.id);
                      }}
                      className="flex h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left hover:bg-surface-1"
                    >
                      <Store className="h-4 w-4 shrink-0 text-fg-3" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-fg-1">
                          {v.name}
                        </div>
                        <div className="truncate text-xs text-fg-3">
                          {v.neighborhood} · {v.matchScore}% match
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Must-haves chip row in dropdown footer */}
              <div className="border-t border-line bg-surface-1 px-3 py-2.5">
                <div className="mb-1.5 text-xs font-medium text-fg-3">
                  Must-haves
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {customThemes.map((t) => (
                    <span
                      key={t}
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-outline bg-surface px-2.5 text-xs font-medium text-fg-1"
                    >
                      <span>{t}</span>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          onCustomThemesChange(
                            customThemes.filter((x) => x !== t)
                          )
                        }
                        aria-label={`Remove ${t}`}
                        className="text-fg-3 hover:text-fg-1"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={themeDraft}
                    onChange={(e) => setThemeDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTheme();
                      }
                    }}
                    placeholder="+ Add theme"
                    className="h-7 w-28 rounded-full border border-dashed border-outline bg-surface px-2.5 text-xs text-fg-1 placeholder:text-fg-3 focus:border-primary focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* N-Person Origin Stack */}
      <div className="mt-2 border-b border-line px-4 pb-2">
        {showCollapsedSummary ? (
          <button
            type="button"
            onClick={() => setStackExpanded(true)}
            className="flex h-11 w-full items-center justify-between gap-2 rounded-lg px-1 text-left transition hover:bg-surface-1"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex items-center -space-x-1.5">
                {origins.slice(0, 5).map((o, idx) => {
                  const chip = originChipCss(idx, isDark);
                  return (
                    <span
                      key={o.id}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ring-2 ring-surface"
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
                  );
                })}
                {origins.length > 5 && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-2 text-xs font-medium text-fg-2 ring-2 ring-surface">
                    +{origins.length - 5}
                  </span>
                )}
              </div>
              <span className="truncate text-sm font-medium text-fg-1 tabular-nums">
                {(() => {
                  const named = origins
                    .map((o) => o.name?.trim())
                    .filter((n): n is string => Boolean(n));
                  const who =
                    named.length > 0
                      ? named.length <= 2
                        ? named.join(", ") +
                          (origins.length > named.length
                            ? ` +${origins.length - named.length}`
                            : "")
                        : `${named.slice(0, 2).join(", ")} +${origins.length - 2}`
                      : `${origins.length} people`;
                  const span =
                    minMin === maxMin
                      ? `${minMin} min`
                      : `${minMin}–${maxMin} min`;
                  return `${who} · ${span}`;
                })()}
              </span>
            </div>
            <ChevronDown className="h-4 w-4 text-fg-3" />
          </button>
        ) : (
          <div>
            {/* Quick Everyone Bar when 4+ people are expanded */}
            {origins.length >= 4 && (
              <div className="mb-1 flex items-center justify-between px-1 text-xs text-fg-3">
                <div className="flex items-center gap-1.5">
                  <span>Everyone:</span>
                  {(["pedestrian", "bicycle", "auto"] as TravelMode[]).map(
                    (m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          applyAllModeAndTime(m, origins[0]?.minutes ?? 15)
                        }
                        className="rounded-full px-2 py-0.5 text-xs font-medium text-fg-2 hover:bg-surface-2 hover:text-fg-1"
                      >
                        {m === "pedestrian"
                          ? "Walk"
                          : m === "bicycle"
                            ? "Bike"
                            : "Drive"}
                      </button>
                    )
                  )}
                </div>
                {allNamed && (
                  <button
                    type="button"
                    onClick={() => setStackExpanded(false)}
                    className="font-medium text-primary hover:underline"
                  >
                    Done
                  </button>
                )}
              </div>
            )}

            {/* Scrollable rows (up to 5 visible rows = 220px) */}
            <div className="max-h-[220px] space-y-0.5 overflow-y-auto">
              {origins.map((pin, idx) => (
                <OriginComboboxRow
                  key={`${pin.id}-${idx}`}
                  pin={pin}
                  index={idx}
                  total={origins.length}
                  isDark={isDark}
                  isPlacing={placing === pin.id}
                  isExcluded={missingSet.has(pin.id)}
                  autoFocusEmpty={pin.id === pendingNewId}
                  biasLat={biasPin.lat}
                  biasLng={biasPin.lng}
                  onCommitOrigin={(next) => updateOriginAt(idx, next)}
                  onRenameOrigin={(name) => renameOriginAt(idx, name)}
                  onRemove={
                    origins.length > 1 ? () => removeOriginAt(idx) : undefined
                  }
                  onArmPlacing={() =>
                    onArmPlacing(placing === pin.id ? null : pin.id)
                  }
                  onCancelEmpty={
                    pin.id === pendingNewId
                      ? () => removeOriginAt(idx)
                      : undefined
                  }
                />
              ))}
            </div>

            {/* Pinned Add Person Row (outside scroller) */}
            <button
              type="button"
              disabled={origins.length >= MAX_ORIGINS}
              onClick={addPerson}
              className="mt-1 flex h-10 w-full items-center gap-2.5 rounded-lg px-1 text-[13px] font-medium text-fg-3 transition hover:bg-surface-1 hover:text-fg-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed border-outline text-fg-3">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <span>
                {origins.length >= MAX_ORIGINS
                  ? `Up to ${MAX_ORIGINS} people`
                  : origins.length === 1
                    ? "Add a person — find a fair midpoint"
                    : "Add another person"}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
