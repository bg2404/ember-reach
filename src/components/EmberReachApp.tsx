"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bike,
  Bookmark,
  Car,
  Compass,
  Eye,
  Flame,
  Footprints,
  HardDrive,
  KeyRound,
  Layers,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  AnalyzedPlace,
  BudgetSummary,
  DataSourceMode,
  IsochroneResponse,
  OriginPin,
  Place,
  PresetScenario,
  SynthesisSummary,
  TravelMode,
} from "@/lib/types";
import { DEMO_PRESETS } from "@/lib/data/presets";
import { formatUsd } from "@/lib/ember/pricing";
import { MapView } from "@/components/MapView";
import { PlaceCard, PlaceDetailDrawer } from "@/components/PlaceCard";
import { BudgetLedger } from "@/components/BudgetLedger";

interface ServerConfig {
  hasModelApiKey: boolean;
  model: string;
  hasGooglePlacesKey: boolean;
  budgetCapUsd: number;
  cumulativeSpendUsd: number;
}

const TRAVEL_MODES: Array<{ id: TravelMode; label: string; icon: React.ReactNode }> = [
  { id: "pedestrian", label: "Walk", icon: <Footprints className="h-3.5 w-3.5" /> },
  { id: "bicycle", label: "Bike", icon: <Bike className="h-3.5 w-3.5" /> },
  { id: "auto", label: "Drive", icon: <Car className="h-3.5 w-3.5" /> },
];

export function EmberReachApp() {
  const initial = DEMO_PRESETS[0];

  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKeyModal, setShowKeyModal] = useState(false);

  const [activePresetId, setActivePresetId] = useState<string>(initial.id);
  const [originA, setOriginA] = useState<OriginPin>(initial.originA);
  const [originB, setOriginB] = useState<OriginPin | null>(initial.originB);
  const [activePlacementPin, setActivePlacementPin] = useState<"A" | "B">("A");

  const [query, setQuery] = useState<string>(initial.query);
  const [customThemes, setCustomThemes] = useState<string[]>(initial.customThemes);
  const [newThemeDraft, setNewThemeDraft] = useState("");
  const [includeVision, setIncludeVision] = useState<boolean>(true);
  const [useLocalCache, setUseLocalCache] = useState<boolean>(true);
  const [dataSource, setDataSource] = useState<DataSourceMode>("sf-curated");

  const [isochrone, setIsochrone] = useState<IsochroneResponse | null>(null);
  const [rawPlaces, setRawPlaces] = useState<Place[]>([]);
  const [analyzedPlaces, setAnalyzedPlaces] = useState<AnalyzedPlace[]>([]);
  const [synthesis, setSynthesis] = useState<SynthesisSummary | null>(null);
  const [budget, setBudget] = useState<BudgetSummary | null>(null);
  const [runMode, setRunMode] = useState<"live-ember" | "preview-no-key" | null>(
    null
  );

  const [isRunning, setIsRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [activeGlobalTheme, setActiveGlobalTheme] = useState<string>("All");
  const [showSavedOnly, setShowSavedOnly] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  // Load server config on mount
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d: ServerConfig) => setConfig(d))
      .catch(() => {});
  }, []);

  const hasActiveKey = Boolean(config?.hasModelApiKey || apiKeyInput.trim());

  const runSearch = useCallback(
    async (overrides?: {
      originA?: OriginPin;
      originB?: OriginPin | null;
      query?: string;
      customThemes?: string[];
      includeVision?: boolean;
      useLocalCache?: boolean;
      dataSource?: DataSourceMode;
    }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const oA = overrides?.originA ?? originA;
      const oB = overrides?.originB !== undefined ? overrides.originB : originB;
      const q = overrides?.query ?? query;
      const themes = overrides?.customThemes ?? customThemes;
      const vision = overrides?.includeVision ?? includeVision;
      const cache = overrides?.useLocalCache ?? useLocalCache;
      const source = overrides?.dataSource ?? dataSource;

      setIsRunning(true);
      setErrorMsg(null);
      setActiveGlobalTheme("All");
      setStatusMessage("Computing road-network isochrone via Valhalla…");

      try {
        // 1. Compute Valhalla road-network isochrone(s) + Turf intersection
        const isoRes = await fetch("/api/isochrone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ originA: oA, originB: oB }),
          signal: controller.signal,
        });
        if (!isoRes.ok) {
          throw new Error("Failed to compute road-network isochrone");
        }
        const isoData = (await isoRes.json()) as IsochroneResponse;
        setIsochrone(isoData);

        if (oB && !isoData.hasOverlap) {
          setRawPlaces([]);
          setAnalyzedPlaces([]);
          setSynthesis({
            headline: "Origin A & Origin B travel zones don’t overlap yet",
            topPickId: "",
            comparisonNote:
              "Increase travel time or switch to biking/driving so the two road-network boundaries intersect.",
            finalists: [],
          });
          setStatusMessage("");
          setIsRunning(false);
          return;
        }

        // 2. Filter places inside the active polygon
        setStatusMessage(
          oB
            ? "Clipping venues inside the 2-person fair overlap zone…"
            : "Finding venues inside your road-network reachability zone…"
        );
        const placesRes = await fetch("/api/places", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            activeZone: isoData.activeZone,
            originA: oA,
            originB: oB,
            dataSource: source,
            query: q,
          }),
          signal: controller.signal,
        });
        if (!placesRes.ok) {
          throw new Error("Failed to load venues in zone");
        }
        const placesData = (await placesRes.json()) as {
          places: Place[];
          note?: string;
        };
        setRawPlaces(placesData.places);

        if (placesData.places.length === 0) {
          setAnalyzedPlaces([]);
          setSynthesis({
            headline: "No venues found inside this boundary",
            topPickId: "",
            comparisonNote:
              placesData.note ||
              "Try widening your travel time or switching to Live OSM mode if your pin is outside San Francisco.",
            finalists: [],
          });
          setStatusMessage("");
          setIsRunning(false);
          return;
        }

        // 3. Stream Muse Ember 3-stage pipeline via SSE
        setStatusMessage(
          `Sending ${placesData.places.length} reachable venues to Muse Ember…`
        );
        const analyzeRes = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            places: placesData.places,
            query: q,
            customThemes: themes,
            originA: oA,
            originB: oB,
            includeVision: vision,
            useLocalCache: cache,
            apiKeyOverride: apiKeyInput.trim() || undefined,
          }),
          signal: controller.signal,
        });

        if (!analyzeRes.ok || !analyzeRes.body) {
          throw new Error("Muse Ember analysis endpoint returned an error");
        }

        const reader = analyzeRes.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!line) continue;
            const payload = JSON.parse(line.slice(6));
            if (payload.type === "status" && payload.message) {
              setStatusMessage(payload.message);
            } else if (payload.type === "batch") {
              if (payload.message) setStatusMessage(payload.message);
              if (payload.places) setAnalyzedPlaces(payload.places);
              if (payload.budget) setBudget(payload.budget);
            } else if (payload.type === "complete") {
              if (payload.places) setAnalyzedPlaces(payload.places);
              if (payload.synthesis) setSynthesis(payload.synthesis);
              if (payload.budget) setBudget(payload.budget);
              if (payload.mode) setRunMode(payload.mode);
              setStatusMessage("");
            } else if (payload.type === "error") {
              setErrorMsg(payload.message || "Muse Ember call failed");
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setErrorMsg(err instanceof Error ? err.message : "Search failed");
        }
      } finally {
        setIsRunning(false);
      }
    },
    [originA, originB, query, customThemes, includeVision, useLocalCache, dataSource, apiKeyInput]
  );

  // Auto-run the initial showcase preset on mount so the map is immediately alive!
  const didAutoRun = useRef(false);
  useEffect(() => {
    if (didAutoRun.current) return;
    didAutoRun.current = true;
    runSearch();
  }, [runSearch]);

  const applyPreset = (preset: PresetScenario) => {
    setActivePresetId(preset.id);
    setOriginA(preset.originA);
    setOriginB(preset.originB);
    setActivePlacementPin("A");
    setQuery(preset.query);
    setCustomThemes(preset.customThemes);
    setIncludeVision(preset.includeVision);
    setSelectedPlaceId(null);
    setDataSource("sf-curated");
    runSearch({
      originA: preset.originA,
      originB: preset.originB,
      query: preset.query,
      customThemes: preset.customThemes,
      includeVision: preset.includeVision,
      dataSource: "sf-curated",
    });
  };

  const handleMapClickPin = useCallback(
    (lat: number, lng: number) => {
      if (activePlacementPin === "B" && originB) {
        setOriginB({
          ...originB,
          lat,
          lng,
          label: `Pin B (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        });
      } else {
        setOriginA((prev) => ({
          ...prev,
          lat,
          lng,
          label: `Pin A (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        }));
      }
      setActivePresetId("custom");
    },
    [activePlacementPin, originB]
  );

  const toggleOriginB = () => {
    if (originB) {
      setOriginB(null);
      setActivePlacementPin("A");
    } else {
      setOriginB({
        id: "B",
        label: "North Beach",
        lat: 37.7995,
        lng: -122.4091,
        mode: originA.mode,
        minutes: originA.minutes,
        reverse: false,
      });
      setActivePlacementPin("B");
    }
    setActivePresetId("custom");
  };

  const addCustomTheme = () => {
    const clean = newThemeDraft.trim();
    if (!clean || customThemes.includes(clean)) return;
    setCustomThemes((prev) => [...prev, clean]);
    setNewThemeDraft("");
  };

  const toggleSavePlace = (id: string) => {
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const availableThemes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of analyzedPlaces) {
      for (const t of p.themes) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([t]) => t)
      .slice(0, 10);
  }, [analyzedPlaces]);

  const visiblePlaces = useMemo(() => {
    return analyzedPlaces.filter((p) => {
      if (showSavedOnly && !savedIds.includes(p.id)) return false;
      if (activeGlobalTheme !== "All" && !p.themes.includes(activeGlobalTheme)) {
        return false;
      }
      return true;
    });
  }, [analyzedPlaces, activeGlobalTheme, showSavedOnly, savedIds]);

  const selectedPlace = useMemo(
    () => analyzedPlaces.find((p) => p.id === selectedPlaceId) ?? null,
    [analyzedPlaces, selectedPlaceId]
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#090c12]">
      {/* Top Navigation Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-[#0c1019] px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-400 text-slate-950 shadow-lg shadow-orange-950/50">
            <Flame className="h-4.5 w-4.5 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-white">
                EmberReach
              </h1>
              <span className="rounded-md bg-orange-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-orange-300 ring-1 ring-orange-500/30">
                muse-ember-1.0
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Network-Aware Isochrones + Multimodal Places Intelligence
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Shortlist Toggle */}
          <button
            type="button"
            onClick={() => setShowSavedOnly((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
              showSavedOnly
                ? "border-orange-400/50 bg-orange-500/15 text-orange-200"
                : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>Saved ({savedIds.length})</span>
          </button>

          {/* API Key Status / Override Button */}
          <button
            type="button"
            onClick={() => setShowKeyModal((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              hasActiveKey
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20"
                : "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>
              {hasActiveKey ? "Live Meta API Ready" : "Preview Mode · Add Key"}
            </span>
          </button>

          {/* Mini Budget Chip */}
          <div className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs sm:flex">
            <span className="text-slate-400">Budget:</span>
            <span className="font-mono font-semibold text-emerald-300">
              {formatUsd(
                budget?.cumulativeSpendUsd ?? config?.cumulativeSpendUsd ?? 0
              )}
            </span>
            <span className="text-slate-500">/ $10.00</span>
          </div>
        </div>
      </header>

      {/* Optional Runtime MODEL_API_KEY Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#101624] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                Meta Model API Key (muse-ember-1.0)
              </h2>
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              {config?.hasModelApiKey
                ? "MODEL_API_KEY is already configured on the server via .env.local. You can optionally override it for this browser session below."
                : "Paste your Meta Model API key here for this browser session (kept in memory only), or set MODEL_API_KEY in .env.local."}
            </p>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="LLM|... or Meta Model API key"
              className="mt-3 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-orange-400 focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              {apiKeyInput && (
                <button
                  type="button"
                  onClick={() => setApiKeyInput("")}
                  className="rounded-xl border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowKeyModal(false);
                  runSearch();
                }}
                className="rounded-xl bg-orange-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-orange-400"
              >
                Save & Run Live Ember
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Explorer Rail */}
        <aside className="flex w-[440px] max-w-[48vw] shrink-0 flex-col border-r border-white/10 bg-[#0b0f18]">
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {/* 1. One-Click Judge Presets */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Showcase Scenarios
                </span>
                <span className="text-[10px] text-slate-500">
                  Valhalla GeoJSON + Ember
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      activePresetId === preset.id
                        ? "border-orange-400/60 bg-orange-500/12 text-white"
                        : "border-white/8 bg-white/[0.02] text-slate-300 hover:border-white/18 hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="text-xs font-semibold">{preset.title}</div>
                    <div className="mt-0.5 truncate text-[10px] text-slate-400">
                      {preset.subtitle}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Network-Aware Reachability Controls */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-[#101624] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Compass className="h-3.5 w-3.5 text-orange-400" />
                  Network-Aware Boundaries
                </span>
                <button
                  type="button"
                  onClick={toggleOriginB}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                    originB
                      ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30 hover:bg-cyan-500/25"
                      : "bg-white/[0.06] text-slate-300 hover:bg-white/[0.12]"
                  }`}
                >
                  {originB ? (
                    <>
                      <Trash2 className="h-3 w-3" />
                      Remove Pin B
                    </>
                  ) : (
                    <>
                      <Users className="h-3 w-3" />
                      + 2-Person Overlap
                    </>
                  )}
                </button>
              </div>

              {/* Origin A */}
              <div className="space-y-2 rounded-xl border border-orange-500/25 bg-orange-500/[0.04] p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setActivePlacementPin("A")}
                    className={`flex items-center gap-1.5 font-semibold ${
                      activePlacementPin === "A"
                        ? "text-orange-300"
                        : "text-slate-300"
                    }`}
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-orange-400 text-[10px] font-extrabold text-slate-950">
                      A
                    </span>
                    <span className="truncate">{originA.label}</span>
                  </button>
                  <label className="flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
                    <input
                      type="checkbox"
                      checked={Boolean(originA.reverse)}
                      onChange={(e) =>
                        setOriginA({ ...originA, reverse: e.target.checked })
                      }
                      className="accent-orange-500"
                    />
                    Reverse (Inbound)
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg bg-black/35 p-0.5">
                    {TRAVEL_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setOriginA({ ...originA, mode: m.id })}
                        className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                          originA.mode === m.id
                            ? "bg-orange-500 text-slate-950"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        {m.icon}
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="range"
                      min={5}
                      max={30}
                      step={1}
                      value={originA.minutes}
                      onChange={(e) =>
                        setOriginA({
                          ...originA,
                          minutes: Number(e.target.value),
                        })
                      }
                      className="w-full accent-orange-500"
                    />
                    <span className="w-10 text-right font-mono text-xs font-semibold text-orange-200">
                      {originA.minutes}m
                    </span>
                  </div>
                </div>
              </div>

              {/* Origin B (Optional 2-Person Meetup Overlap) */}
              {originB && (
                <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-cyan-500/[0.04] p-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => setActivePlacementPin("B")}
                      className={`flex items-center gap-1.5 font-semibold ${
                        activePlacementPin === "B"
                          ? "text-cyan-300"
                          : "text-slate-300"
                      }`}
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-400 text-[10px] font-extrabold text-slate-950">
                        B
                      </span>
                      <span className="truncate">{originB.label}</span>
                    </button>
                    <span className="text-[10px] text-cyan-300/80">
                      Click map to move B
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex rounded-lg bg-black/35 p-0.5">
                      {TRAVEL_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setOriginB({ ...originB, mode: m.id })}
                          className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                            originB.mode === m.id
                              ? "bg-cyan-400 text-slate-950"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          {m.icon}
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        type="range"
                        min={5}
                        max={30}
                        step={1}
                        value={originB.minutes}
                        onChange={(e) =>
                          setOriginB({
                            ...originB,
                            minutes: Number(e.target.value),
                          })
                        }
                        className="w-full accent-cyan-400"
                      />
                      <span className="w-10 text-right font-mono text-xs font-semibold text-cyan-200">
                        {originB.minutes}m
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Data Source Switcher */}
              <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                <span className="flex items-center gap-1 text-slate-400">
                  <Layers className="h-3.5 w-3.5" />
                  Places Data:
                </span>
                <div className="flex rounded-lg bg-black/35 p-0.5">
                  {(
                    [
                      { id: "sf-curated", label: "SF Showcase" },
                      { id: "osm-live", label: "Live OSM" },
                      { id: "google-live", label: "Google Places" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDataSource(opt.id)}
                      className={`rounded-md px-2 py-1 text-[10px] font-medium transition ${
                        dataSource === opt.id
                          ? "bg-slate-700 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 3. Custom Multimodal Vibe Query & Controls */}
            <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#101624] p-3.5">
              <label className="block text-xs font-semibold text-slate-100">
                What vibe or criteria are you looking for?
              </label>
              <textarea
                rows={2}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. Quiet sunlit cafe with fast Wi-Fi & outlets for 3 hours of coding..."
                className="w-full resize-none rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-xs leading-relaxed text-slate-100 placeholder-slate-500 focus:border-orange-400 focus:outline-none"
              />

              {/* Custom Themes */}
              <div>
                <div className="mb-1.5 text-[10px] font-medium text-slate-400">
                  Custom Theme Chips (Ember tags photos & reviews to these):
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {customThemes.map((t) => (
                    <span
                      key={t}
                      className="flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-0.5 text-[11px] font-medium text-orange-200 ring-1 ring-orange-500/25"
                    >
                      {t}
                      <button
                        type="button"
                        onClick={() =>
                          setCustomThemes((prev) => prev.filter((x) => x !== t))
                        }
                        className="text-orange-300/70 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newThemeDraft}
                      onChange={(e) => setNewThemeDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomTheme();
                        }
                      }}
                      placeholder="+ custom theme"
                      className="w-28 rounded-full border border-white/12 bg-black/35 px-2.5 py-0.5 text-[11px] text-slate-200 placeholder-slate-500 focus:border-orange-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={addCustomTheme}
                      className="rounded-full bg-white/10 p-1 text-slate-300 hover:bg-white/20"
                      aria-label="Add theme"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Efficiency Toggles */}
              <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-300">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={includeVision}
                    onChange={(e) => setIncludeVision(e.target.checked)}
                    className="accent-orange-500"
                  />
                  <Eye className="h-3.5 w-3.5 text-orange-400" />
                  <span>512px Vision</span>
                </label>

                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={useLocalCache}
                    onChange={(e) => setUseLocalCache(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Disk Cache ($0 Dev)</span>
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="button"
                disabled={isRunning}
                onClick={() => runSearch()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-orange-950/40 transition hover:brightness-110 disabled:opacity-60"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Running Muse Ember Pipeline…</span>
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4 stroke-[2.5]" />
                    <span>Analyze Reachable Places with Muse Ember</span>
                  </>
                )}
              </button>

              {statusMessage && (
                <div className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-[11px] text-orange-200">
                  <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-orange-400" />
                  <span>{statusMessage}</span>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* 4. Stage-3 Synthesis Verdict Banner */}
            {synthesis && (
              <div className="rounded-2xl border border-orange-500/30 bg-gradient-to-br from-orange-500/12 via-amber-500/[0.06] to-transparent p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-orange-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Ember Decision Brief</span>
                  </div>
                  {runMode === "preview-no-key" && (
                    <button
                      type="button"
                      onClick={() => setShowKeyModal(true)}
                      className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30"
                    >
                      Preview · Add Key
                    </button>
                  )}
                </div>
                <h2 className="mt-1 text-sm font-bold text-white">
                  {synthesis.headline}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {synthesis.comparisonNote}
                </p>
                {synthesis.meetupTip && (
                  <div className="mt-2 rounded-lg bg-emerald-500/12 px-2.5 py-1.5 text-[11px] text-emerald-200 ring-1 ring-emerald-500/25">
                    {synthesis.meetupTip}
                  </div>
                )}
              </div>
            )}

            {/* 5. Global Theme Filter Chips + Ranked Place Cards */}
            {analyzedPlaces.length > 0 && (
              <div className="space-y-2.5 pb-6">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">
                    Reachable Venues ({visiblePlaces.length}/{analyzedPlaces.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Sorted by Ember match
                  </span>
                </div>

                {/* Theme Filter Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {["All", ...availableThemes].map((theme) => (
                    <button
                      key={theme}
                      type="button"
                      onClick={() => setActiveGlobalTheme(theme)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        activeGlobalTheme === theme
                          ? "bg-white text-slate-950"
                          : "bg-white/[0.06] text-slate-300 hover:bg-white/[0.12]"
                      }`}
                    >
                      {theme}
                    </button>
                  ))}
                </div>

                {/* Cards */}
                <div className="space-y-2.5">
                  {visiblePlaces.map((place) => (
                    <PlaceCard
                      key={place.id}
                      place={place}
                      isSelected={place.id === selectedPlaceId}
                      isSaved={savedIds.includes(place.id)}
                      isTopPick={place.id === synthesis?.topPickId}
                      originA={originA}
                      originB={originB}
                      onSelect={() => setSelectedPlaceId(place.id)}
                      onToggleSave={() => toggleSavePlace(place.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {!isRunning && analyzedPlaces.length === 0 && rawPlaces.length === 0 && (
              <div className="rounded-2xl border border-white/8 bg-white/[0.02] p-6 text-center text-xs text-slate-400">
                <MapPin className="mx-auto mb-2 h-5 w-5 text-slate-500" />
                Pick a preset or click the map to drop your origin pin and explore
                network-aware places.
              </div>
            )}
          </div>
        </aside>

        {/* Right Interactive Map + Floating Overlays */}
        <main className="relative flex-1 bg-[#070a10]">
          <MapView
            originA={originA}
            originB={originB}
            isochrone={isochrone}
            places={analyzedPlaces.length > 0 ? visiblePlaces : rawPlaces}
            selectedPlaceId={selectedPlaceId}
            topPickId={synthesis?.topPickId ?? null}
            activePlacementPin={activePlacementPin}
            onMapClickPin={handleMapClickPin}
            onSelectPlace={(id) => setSelectedPlaceId(id)}
          />

          {/* Floating In-App Place Detail Sheet (Places UI Kit Pro Pattern) */}
          {selectedPlace && (
            <div className="pointer-events-none absolute left-4 top-16 z-30">
              <PlaceDetailDrawer
                place={selectedPlace}
                originA={originA}
                originB={originB}
                isSaved={savedIds.includes(selectedPlace.id)}
                onClose={() => setSelectedPlaceId(null)}
                onToggleSave={() => toggleSavePlace(selectedPlace.id)}
              />
            </div>
          )}

          {/* Floating Live $10 Budget & Cache Telemetry Drawer */}
          <div className="pointer-events-none absolute bottom-4 right-4 z-20">
            <BudgetLedger
              budget={budget}
              cumulativeFallbackUsd={config?.cumulativeSpendUsd ?? 0}
              mode={runMode}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
