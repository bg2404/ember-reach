"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bike,
  Car,
  ChevronDown,
  Clock,
  Flame,
  Footprints,
  Loader2,
  LocateFixed,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import type {
  AnalyzedPlace,
  AutocompleteSuggestion,
  OriginPin,
  TravelMode,
} from "@/lib/types";
import {
  MAX_ORIGINS,
  originChipCss,
  originDisplayName,
  originHex,
} from "@/lib/origins";
import { searchLocalBayAreaIndex } from "@/lib/data/local-places-index";

export interface PlanReceiptBanner {
  id: number;
  text: string;
  isError?: boolean;
  canUndo?: boolean;
}

interface ReachBarProps {
  query: string;
  vibeLabel?: string;
  onQueryChange: (q: string) => void;
  customThemes: string[];
  onCustomThemesChange: (themes: string[]) => void;
  origins: OriginPin[];
  missingOriginIds: string[];
  pulsedOriginIds: string[];
  onChangeOrigins: (next: OriginPin[], triggerReach?: boolean) => void;
  placing: string | null;
  onArmPlacing: (originId: string | null) => void;
  onSubmitPrompt: (text: string) => Promise<{ ok: boolean; openDrawer?: boolean }>;
  onSubmitSearch: () => void;
  stale: boolean;
  isPlanning: boolean;
  isRunning: boolean;
  theme: "light" | "dark";
  currentPlaces: AnalyzedPlace[];
  onSelectVenueDirect: (placeId: string) => void;
  planReceipt: PlanReceiptBanner | null;
  onUndoPlan: () => void;
  onDismissReceipt: () => void;
}

const MODES: Array<{ id: TravelMode; label: string; icon: React.ReactNode }> = [
  { id: "pedestrian", label: "Walk", icon: <Footprints className="h-4 w-4" /> },
  { id: "bicycle", label: "Bike", icon: <Bike className="h-4 w-4" /> },
  { id: "auto", label: "Drive", icon: <Car className="h-4 w-4" /> },
];

const TRY_SAYING_EXAMPLES = [
  "Jason walking 15m from Brickell & Lucia driving 25m from Aventura, rooftop cocktails",
  "Switch to waterfront seafood with patio seating",
  "Add Raul biking 20 min from Coconut Grove",
];

function shortPlaceName(label: string): string {
  return label.replace(/\s*\([^)]*\)/g, "").trim();
}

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
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (r): r is RecentOrigin =>
          Boolean(r) &&
          typeof r === "object" &&
          typeof r.id === "string" &&
          typeof r.label === "string" &&
          typeof r.lat === "number" &&
          Number.isFinite(r.lat) &&
          typeof r.lng === "number" &&
          Number.isFinite(r.lng)
      )
      .slice(0, 5);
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
  vibeLabel,
  onQueryChange,
  customThemes,
  onCustomThemesChange,
  origins,
  missingOriginIds,
  pulsedOriginIds,
  onChangeOrigins,
  placing,
  onArmPlacing,
  onSubmitPrompt,
  onSubmitSearch,
  stale,
  isPlanning,
  isRunning,
  theme,
  currentPlaces,
  onSelectVenueDirect,
  planReceipt,
  onUndoPlan,
  onDismissReceipt,
}: ReachBarProps) {
  const [promptDraft, setPromptDraft] = useState("");
  const [omniFocused, setOmniFocused] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [themeDraft, setThemeDraft] = useState("");
  const [pendingNewId, setPendingNewId] = useState<string | null>(null);
  const [flashedOriginId, setFlashedOriginId] = useState<string | null>(null);
  const [receiptPaused, setReceiptPaused] = useState(false);

  const omniRef = useRef<HTMLDivElement | null>(null);
  const promptInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const isDark = theme === "dark";
  const busy = isPlanning || isRunning;
  const missingSet = useMemo(() => new Set(missingOriginIds), [missingOriginIds]);
  const pulsedSet = useMemo(() => new Set(pulsedOriginIds), [pulsedOriginIds]);

  // Auto-open manual drawer ONLY for pin placement or a newly added empty person
  useEffect(() => {
    if (placing || pendingNewId) {
      setDrawerOpen(true);
    }
  }, [placing, pendingNewId]);

  // Reset hover pause whenever a new receipt arrives
  useEffect(() => {
    setReceiptPaused(false);
  }, [planReceipt?.id]);

  // 8-second auto-dismiss for the in-place receipt banner (pauses while running or hovered)
  useEffect(() => {
    if (!planReceipt || receiptPaused || isRunning || isPlanning) return;
    const t = setTimeout(() => {
      onDismissReceipt();
    }, 8000);
    return () => clearTimeout(t);
  }, [planReceipt, receiptPaused, isRunning, isPlanning, onDismissReceipt]);

  useEffect(() => {
    if (!omniFocused) return;
    const onDown = (e: MouseEvent) => {
      if (omniRef.current && !omniRef.current.contains(e.target as Node)) {
        setOmniFocused(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOmniFocused(false);
        promptInputRef.current?.blur();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [omniFocused]);

  const addTheme = () => {
    const clean = themeDraft.trim().slice(0, 40);
    if (!clean || customThemes.includes(clean) || customThemes.length >= 8) return;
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
      lat: refPin?.lat ?? 25.7743,
      lng: refPin?.lng ?? -80.1937,
      mode: refPin?.mode ?? "auto",
      minutes: refPin?.minutes ?? 18,
      reverse: false,
    };
    setPendingNewId(nextLetter);
    setDrawerOpen(true);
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
    onChangeOrigins(copy, false);
  };

  const removeOriginAt = (idx: number, triggerReach = true) => {
    if (origins.length <= 1) return;
    const removed = origins[idx];
    if (removed.id === pendingNewId) setPendingNewId(null);
    if (placing === removed.id) onArmPlacing(null);
    const remaining = origins
      .filter((_, i) => i !== idx)
      .map((o, i) => ({ ...o, id: String.fromCharCode(65 + i) }));
    onChangeOrigins(remaining, triggerReach);
  };

  const applyAllModeAndTime = (mode: TravelMode, minutes: number) => {
    const next = origins.map((o) => ({ ...o, mode, minutes }));
    onChangeOrigins(next, true);
  };

  const openDrawerToOrigin = (originId?: string) => {
    onDismissReceipt();
    setDrawerOpen(true);
    if (originId) {
      setFlashedOriginId(originId);
      requestAnimationFrame(() => {
        rowRefs.current.get(originId)?.scrollIntoView({ block: "nearest" });
      });
      setTimeout(() => {
        setFlashedOriginId((prev) => (prev === originId ? null : prev));
      }, 1000);
    }
  };

  const handlePromptFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOmniFocused(false);
    const trimmed = promptDraft.trim();
    if (!trimmed) {
      if (stale && !busy) {
        setDrawerOpen(false);
        onSubmitSearch();
      }
      return;
    }
    const res = await onSubmitPrompt(trimmed);
    if (res.ok) {
      setPromptDraft("");
      setDrawerOpen(Boolean(res.openDrawer));
    } else if (res.openDrawer) {
      setDrawerOpen(true);
    }
  };

  const matchingVenues = useMemo(() => {
    const q = promptDraft.trim().toLowerCase();
    if (!q) return [] as AnalyzedPlace[];
    return currentPlaces
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.neighborhood.toLowerCase().includes(q)
      )
      .slice(0, 2);
  }, [promptDraft, currentPlaces]);

  const biasPin = origins[0] ?? { lat: 25.7743, lng: -80.1937 };
  const hasPromptText = promptDraft.trim().length > 0;

  return (
    <div className="relative">
      {/* 1. AI-First Natural-Language Prompt Pill (48px) */}
      <div className="px-4 pt-3" ref={omniRef}>
        <div className="relative">
          <form
            onSubmit={handlePromptFormSubmit}
            className="er-float flex h-12 items-center rounded-full pl-3.5 pr-1"
          >
            <Flame
              className="mr-2.5 h-5 w-5 shrink-0 text-ember"
              aria-hidden="true"
            />
            <input
              ref={promptInputRef}
              type="text"
              value={promptDraft}
              onFocus={() => setOmniFocused(true)}
              onChange={(e) => {
                setPromptDraft(e.target.value);
                if (planReceipt) onDismissReceipt();
              }}
              placeholder="Who's meeting, where, and the vibe…"
              className="min-w-0 flex-1 bg-transparent text-[15px] leading-5 text-fg-1 placeholder:text-fg-3 focus:outline-none"
            />
            {promptDraft && !busy && (
              <button
                type="button"
                onClick={() => setPromptDraft("")}
                aria-label="Clear input"
                className="mr-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg-1"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={isPlanning || (!hasPromptText && (isRunning || !stale))}
              aria-label={
                isPlanning
                  ? "Reading your plan"
                  : hasPromptText
                    ? "Plan it"
                    : isRunning
                      ? "Searching"
                      : stale
                        ? "Update results"
                        : "Type a plan"
              }
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
                isPlanning || (isRunning && !hasPromptText)
                  ? "bg-primary-tint text-on-primary-tint"
                  : hasPromptText || stale
                    ? "bg-primary text-on-primary hover:bg-primary-hover"
                    : "text-fg-off"
              }`}
            >
              {isPlanning || (isRunning && !hasPromptText) ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : !hasPromptText && stale ? (
                <RefreshCw className="h-4 w-4" />
              ) : (
                <ArrowRight className="h-4.5 w-4.5" />
              )}
            </button>
          </form>

          {/* Clean Prompt Dropdown: Try saying + Jump to current venues */}
          {omniFocused && (
            <div className="er-float absolute inset-x-0 top-14 z-30 overflow-hidden rounded-2xl shadow-e3">
              {!hasPromptText ? (
                <div className="p-2">
                  <div className="px-2.5 py-1 text-xs font-medium text-fg-3">
                    Try saying
                  </div>
                  {TRY_SAYING_EXAMPLES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setPromptDraft(example);
                        setOmniFocused(false);
                        promptInputRef.current?.focus();
                      }}
                      className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-fg-2 hover:bg-surface-1 hover:text-fg-1"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-ember" />
                      <span className="line-clamp-2">{example}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-1.5">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      handlePromptFormSubmit(e);
                    }}
                    className="flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] font-medium text-fg-1 hover:bg-surface-1"
                  >
                    <Sparkles className="h-4 w-4 shrink-0 text-ember" />
                    <span className="truncate">
                      Plan &ldquo;{promptDraft.trim()}&rdquo;
                    </span>
                  </button>

                  {matchingVenues.length > 0 && (
                    <div className="mt-1 border-t border-line pt-1">
                      <div className="px-2.5 py-0.5 text-xs font-medium text-fg-3">
                        Jump to
                      </div>
                      {matchingVenues.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setOmniFocused(false);
                            onSelectVenueDirect(v.id);
                          }}
                          className="flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-surface-1"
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
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2. Collapsed Plan Summary Strip OR Expanded Manual Override Drawer */}
      <div className="mt-2.5 border-b border-line px-4 pb-2.5">
        {!drawerOpen ? (
          <div className="space-y-2">
            {/* Row A: Scrollable Person Chips */}
            <div
              className="overflow-hidden"
              style={{
                maskImage:
                  "linear-gradient(to right, black calc(100% - 18px), transparent 100%)",
                WebkitMaskImage:
                  "linear-gradient(to right, black calc(100% - 18px), transparent 100%)",
              }}
            >
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-0.5 pr-4">
                {origins.map((o, idx) => {
                  const chip = originChipCss(idx, isDark);
                  const compact = origins.length >= 3;
                  const shortPlace = shortPlaceName(o.label);
                  const who = originDisplayName(o);
                  const excluded = missingSet.has(o.id);
                  const pulsed = pulsedSet.has(o.id);
                  return (
                    <button
                      key={`${o.id}-${idx}`}
                      type="button"
                      onClick={() => openDrawerToOrigin(o.id)}
                      title={`${who}${o.label ? ` · ${o.label}` : ""} · ${o.minutes} min`}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-outline bg-surface pl-1.5 pr-2.5 text-[13px] text-fg-1 transition hover:bg-surface-1 ${
                        excluded
                          ? "ring-1 ring-warn"
                          : pulsed
                            ? "ring-2 ring-ember/60"
                            : ""
                      }`}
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
                      {o.name?.trim() && (
                        <span className="max-w-[68px] truncate font-medium">
                          {o.name.trim()}
                        </span>
                      )}
                      {!compact && shortPlace && (
                        <span className="max-w-[104px] truncate text-fg-2">
                          {o.name?.trim() ? `· ${shortPlace}` : shortPlace}
                        </span>
                      )}
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-fg-3 tabular-nums">
                        {modeShortIcon(o.mode)}
                        <span>{o.minutes}m</span>
                      </span>
                    </button>
                  );
                })}
                {origins.length < MAX_ORIGINS && (
                  <button
                    type="button"
                    onClick={addPerson}
                    aria-label="Add person"
                    title="Add person"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-dashed border-outline text-fg-3 transition hover:bg-surface-1 hover:text-fg-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Row B: Either 8s In-Place AI Receipt OR Vibe + Must-haves + Edit */}
            {planReceipt ? (
              <div
                onMouseEnter={() => setReceiptPaused(true)}
                onMouseLeave={() => setReceiptPaused(false)}
                aria-label={`Muse Ember updated your plan: ${planReceipt.text}`}
                className="flex h-6 items-center justify-between gap-2 text-[13px]"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <Sparkles
                    className={`h-3.5 w-3.5 shrink-0 ${
                      planReceipt.isError ? "text-fg-3" : "text-ember"
                    }`}
                  />
                  <span
                    className={`truncate ${
                      planReceipt.isError ? "text-fg-3" : "text-fg-2"
                    }`}
                  >
                    {planReceipt.text}
                  </span>
                </div>
                {planReceipt.canUndo ? (
                  <button
                    type="button"
                    onClick={onUndoPlan}
                    className="shrink-0 text-[13px] font-medium text-primary hover:underline"
                  >
                    Undo
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openDrawerToOrigin()}
                    className="shrink-0 text-[13px] font-medium text-primary hover:underline"
                  >
                    Edit
                  </button>
                )}
              </div>
            ) : (
              <div className="flex h-6 items-center justify-between gap-2 text-[13px]">
                <button
                  type="button"
                  onClick={() => openDrawerToOrigin()}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <span className="min-w-[84px] truncate font-medium text-fg-1">
                    {vibeLabel || query}
                  </span>
                  {customThemes.slice(0, 2).map((t) => (
                    <span
                      key={t}
                      className="inline-flex h-6 max-w-[96px] shrink-0 items-center truncate rounded-full bg-surface-2 px-2 text-xs text-fg-2"
                    >
                      {t}
                    </span>
                  ))}
                  {customThemes.length > 2 && (
                    <span className="shrink-0 text-xs text-fg-3 tabular-nums">
                      +{customThemes.length - 2}
                    </span>
                  )}
                </button>
                {stale ? (
                  <button
                    type="button"
                    onClick={onSubmitSearch}
                    className="shrink-0 text-[13px] font-medium text-primary hover:underline"
                  >
                    Update
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openDrawerToOrigin()}
                    className="shrink-0 text-[13px] font-medium text-primary hover:underline"
                  >
                    Edit
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Expanded Manual Override Drawer (flat on sidebar surface, no double chrome) */
          <div className="space-y-2.5">
            {/* Full Vibe Query Input */}
            <div className="flex h-9 items-center gap-2 rounded-lg bg-surface-1 px-2.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-ember" />
              <input
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    setDrawerOpen(false);
                    onSubmitSearch();
                  }
                }}
                placeholder="What's the vibe?"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-fg-1 placeholder:text-fg-off focus:outline-none"
              />
            </div>

            {/* Must-Haves Chips + Inline Add */}
            <div className="flex flex-wrap items-center gap-1.5">
              {customThemes.map((t) => (
                <span
                  key={t}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-outline bg-surface px-2.5 text-xs font-medium text-fg-1"
                >
                  <span>{t}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onCustomThemesChange(customThemes.filter((x) => x !== t))
                    }
                    aria-label={`Remove ${t}`}
                    className="text-fg-3 hover:text-fg-1"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
              {customThemes.length < 8 && (
                <input
                  type="text"
                  value={themeDraft}
                  maxLength={40}
                  onChange={(e) => setThemeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTheme();
                    }
                  }}
                  placeholder="+ Add must-have"
                  className="h-7 w-32 rounded-full border border-dashed border-outline bg-surface px-2.5 text-xs text-fg-1 placeholder:text-fg-3 focus:border-primary focus:outline-none"
                />
              )}
            </div>

            {/* Quick Everyone Bar when 4+ people */}
            {origins.length >= 4 && (
              <div className="flex items-center gap-1.5 px-1 text-xs text-fg-3">
                <span>Everyone:</span>
                {(["pedestrian", "bicycle", "auto"] as TravelMode[]).map(
                  (m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        applyAllModeAndTime(m, origins[0]?.minutes ?? 18)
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
            )}

            {/* Scrollable People Rows (capped at 176px) */}
            <div className="max-h-[176px] space-y-0.5 overflow-y-auto">
              {origins.map((pin, idx) => (
                <div
                  key={`${pin.id}-${idx}`}
                  ref={(el) => {
                    if (el) rowRefs.current.set(pin.id, el);
                    else rowRefs.current.delete(pin.id);
                  }}
                  className={`rounded-lg transition-colors duration-300 ${
                    flashedOriginId === pin.id ? "bg-surface-1" : ""
                  }`}
                >
                  <OriginComboboxRow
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
                        ? () => removeOriginAt(idx, false)
                        : undefined
                    }
                  />
                </div>
              ))}
            </div>

            {/* Footer: Add Person + Done / Update Results */}
            <div className="flex items-center justify-between pt-0.5">
              <button
                type="button"
                disabled={origins.length >= MAX_ORIGINS}
                onClick={addPerson}
                className="flex h-9 items-center gap-2 rounded-lg px-1.5 text-[13px] font-medium text-fg-3 transition hover:bg-surface-1 hover:text-fg-1 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-dashed border-outline text-fg-3">
                  <Plus className="h-3 w-3" />
                </span>
                <span>
                  {origins.length >= MAX_ORIGINS
                    ? `Up to ${MAX_ORIGINS} people`
                    : "Add person"}
                </span>
              </button>

              {stale ? (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onSubmitSearch();
                  }}
                  className="h-8 rounded-full bg-primary px-3.5 text-[13px] font-medium text-on-primary transition hover:bg-primary-hover"
                >
                  Update results
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="h-8 rounded-full px-3 text-[13px] font-medium text-primary hover:bg-surface-1"
                >
                  Done
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
