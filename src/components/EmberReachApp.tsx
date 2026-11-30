"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bike,
  Bookmark,
  Car,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Footprints,
  HardDrive,
  KeyRound,
  Layers,
  Loader2,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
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
import { MapView } from "@/components/MapView";
import { PlaceCard, PlaceDetailView } from "@/components/PlaceCard";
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

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showTravelControls, setShowTravelControls] = useState(false);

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
      setStatusMessage("Computing road-network reachability via Valhalla…");

      try {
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

        setStatusMessage(
          oB
            ? "Finding venues inside the 2-person fair overlap zone…"
            : "Finding venues inside your travel boundary…"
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
              "Try widening your travel time or switching to Live OSM / Google Places if your pin is outside SF.",
            finalists: [],
          });
          setStatusMessage("");
          setIsRunning(false);
          return;
        }

        setStatusMessage(
          `Analyzing ${placesData.places.length} reachable places with Muse Ember…`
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
    setSidebarOpen(true);
    runSearch({
      originA: preset.originA,
      originB: preset.originB,
      query: preset.query,
      customThemes: preset.customThemes,
      includeVision: preset.includeVision,
      dataSource,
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
      setShowTravelControls(true);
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
      setShowTravelControls(true);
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

  const handleSelectPlace = useCallback((id: string) => {
    setSelectedPlaceId(id);
    setSidebarOpen(true);
  }, []);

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
      .slice(0, 8);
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

  const modeLabel = (m: TravelMode) =>
    m === "pedestrian" ? "walk" : m === "bicycle" ? "bike" : "drive";

  return (
    <div
      className={`${
        theme === "dark" ? "dark" : ""
      } relative h-screen w-screen overflow-hidden bg-[#f8f4f0] dark:bg-[#17181c]`}
    >
      {/* Full-Bleed Interactive Google-Maps-Style Canvas */}
      <div className="absolute inset-0">
        <MapView
          originA={originA}
          originB={originB}
          isochrone={isochrone}
          places={analyzedPlaces.length > 0 ? visiblePlaces : rawPlaces}
          selectedPlaceId={selectedPlaceId}
          topPickId={synthesis?.topPickId ?? null}
          activePlacementPin={activePlacementPin}
          sidebarOpen={sidebarOpen}
          theme={theme}
          onThemeChange={setTheme}
          onMapClickPin={handleMapClickPin}
          onSelectPlace={handleSelectPlace}
        />
      </div>

      {/* Left Google Maps Sheet (Crisp White in Light Mode, Charcoal #202124 in Dark Mode) */}
      <aside
        className={`gmaps-shadow-lg absolute bottom-0 left-0 top-0 z-30 flex w-[408px] max-w-[92vw] flex-col bg-white transition-transform duration-300 dark:border-r dark:border-[#3c4043] dark:bg-[#202124] ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Edge Collapse Tab */}
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          aria-label={sidebarOpen ? "Collapse side panel" : "Expand side panel"}
          className="gmaps-shadow absolute -right-6 top-1/2 flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 border-slate-200 bg-white text-[#5f6368] hover:bg-slate-50 hover:text-[#202124] dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6] dark:hover:bg-[#303134] dark:hover:text-[#e8eaed]"
        >
          {sidebarOpen ? (
            <ChevronLeft className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </button>

        {selectedPlace ? (
          <PlaceDetailView
            place={selectedPlace}
            originA={originA}
            originB={originB}
            isSaved={savedIds.includes(selectedPlace.id)}
            onBack={() => setSelectedPlaceId(null)}
            onToggleSave={() => toggleSavePlace(selectedPlace.id)}
          />
        ) : (
          <>
            {/* Top Search Bar Area (Google Maps Omnibox Style) */}
            <div className="border-b border-slate-200 px-3.5 pb-3 pt-3.5 dark:border-[#3c4043]">
              {/* Brand Micro-Header */}
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm">
                    <Flame className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-sm font-bold tracking-tight text-[#202124] dark:text-[#e8eaed]">
                    EmberReach
                  </span>
                  <span className="rounded-full bg-orange-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-500/30">
                    muse-ember-1.0
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTravelControls((v) => !v)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    showTravelControls
                      ? "bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]"
                      : "bg-slate-100 text-[#3c4043] hover:bg-slate-200 dark:bg-[#303134] dark:text-[#e8eaed] dark:hover:bg-[#3c4043]"
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  {showTravelControls ? "Hide options" : "Reach & filters"}
                </button>
              </div>

              {/* Google Maps–Style Rounded Search Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runSearch();
                }}
                className="gmaps-shadow flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 focus-within:border-[#1a73e8] dark:border-[#3c4043] dark:bg-[#303134] dark:focus-within:border-[#8ab4f8]"
              >
                <Search className="h-4 w-4 shrink-0 text-[#5f6368] dark:text-[#9aa0a6]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Describe vibe, Wi-Fi, patio, noise…"
                  className="min-w-0 flex-1 bg-transparent text-xs text-[#202124] placeholder-[#80868b] focus:outline-none dark:text-[#e8eaed] dark:placeholder-[#9aa0a6]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="rounded-full p-0.5 text-[#5f6368] hover:bg-slate-100 dark:text-[#9aa0a6] dark:hover:bg-[#3c4043]"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isRunning}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-[#1a73e8] px-3 py-1 text-xs font-semibold text-white transition hover:bg-[#1765cc] disabled:opacity-60 dark:bg-[#8ab4f8] dark:text-[#202124] dark:hover:bg-[#aecbfa]"
                >
                  {isRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    "Go"
                  )}
                </button>
              </form>

              {/* Compact Reachability Summary Strip */}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setActivePlacementPin("A");
                    setShowTravelControls(true);
                  }}
                  className="flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 font-medium text-[#c5221f] hover:bg-red-100 dark:border-[#f28b82]/30 dark:bg-[#f28b82]/15 dark:text-[#f28b82] dark:hover:bg-[#f28b82]/25"
                >
                  <span className="font-bold">A</span>
                  <span className="max-w-[115px] truncate">{originA.label}</span>
                  <span>
                    · {originA.minutes}m {modeLabel(originA.mode)}
                  </span>
                </button>

                {originB ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePlacementPin("B");
                      setShowTravelControls(true);
                    }}
                    className="flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-medium text-[#1967d2] hover:bg-blue-100 dark:border-[#8ab4f8]/30 dark:bg-[#8ab4f8]/15 dark:text-[#8ab4f8] dark:hover:bg-[#8ab4f8]/25"
                  >
                    <span className="font-bold">B</span>
                    <span className="max-w-[95px] truncate">{originB.label}</span>
                    <span>· {originB.minutes}m</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={toggleOriginB}
                    className="flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 font-medium text-[#5f6368] hover:border-[#1a73e8] hover:text-[#1a73e8] dark:border-[#5f6368] dark:text-[#9aa0a6] dark:hover:border-[#8ab4f8] dark:hover:text-[#8ab4f8]"
                  >
                    <Users className="h-3 w-3" />+ 2-Person Overlap
                  </button>
                )}
              </div>

              {/* Collapsible Reachability, Custom Themes & Data Controls */}
              {showTravelControls && (
                <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-[#f8f9fa] p-3 text-xs dark:border-[#3c4043] dark:bg-[#17181b]">
                  {/* Origin A Controls */}
                  <div className="space-y-1.5 rounded-lg border border-red-200/80 bg-white p-2 dark:border-[#f28b82]/30 dark:bg-[#28292c]">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setActivePlacementPin("A")}
                        className="flex items-center gap-1.5 font-semibold text-[#c5221f] dark:text-[#f28b82]"
                      >
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#ea4335] text-[10px] font-bold text-white">
                          A
                        </span>
                        <span className="truncate">{originA.label}</span>
                      </button>
                      <label className="flex cursor-pointer items-center gap-1 text-[10px] text-[#5f6368] dark:text-[#9aa0a6]">
                        <input
                          type="checkbox"
                          checked={Boolean(originA.reverse)}
                          onChange={(e) =>
                            setOriginA({ ...originA, reverse: e.target.checked })
                          }
                          className="accent-[#1a73e8]"
                        />
                        Inbound
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-[#17181b]">
                        {TRAVEL_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setOriginA({ ...originA, mode: m.id })}
                            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                              originA.mode === m.id
                                ? "bg-white text-[#1a73e8] shadow-sm dark:bg-[#35363a] dark:text-[#8ab4f8]"
                                : "text-[#5f6368] hover:text-[#202124] dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]"
                            }`}
                          >
                            {m.icon}
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={30}
                        value={originA.minutes}
                        onChange={(e) =>
                          setOriginA({ ...originA, minutes: Number(e.target.value) })
                        }
                        className="flex-1 accent-[#ea4335]"
                      />
                      <span className="w-8 text-right font-mono font-semibold text-[#202124] dark:text-[#e8eaed]">
                        {originA.minutes}m
                      </span>
                    </div>
                  </div>

                  {/* Origin B Controls */}
                  {originB && (
                    <div className="space-y-1.5 rounded-lg border border-blue-200/80 bg-white p-2 dark:border-[#8ab4f8]/30 dark:bg-[#28292c]">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setActivePlacementPin("B")}
                          className="flex items-center gap-1.5 font-semibold text-[#1967d2] dark:text-[#8ab4f8]"
                        >
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1a73e8] text-[10px] font-bold text-white">
                            B
                          </span>
                          <span className="truncate">{originB.label}</span>
                        </button>
                        <button
                          type="button"
                          onClick={toggleOriginB}
                          className="flex items-center gap-0.5 text-[10px] text-[#5f6368] hover:text-red-500 dark:text-[#9aa0a6]"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-[#17181b]">
                          {TRAVEL_MODES.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setOriginB({ ...originB, mode: m.id })}
                              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                                originB.mode === m.id
                                  ? "bg-white text-[#1a73e8] shadow-sm dark:bg-[#35363a] dark:text-[#8ab4f8]"
                                  : "text-[#5f6368] hover:text-[#202124] dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]"
                              }`}
                            >
                              {m.icon}
                              {m.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={30}
                          value={originB.minutes}
                          onChange={(e) =>
                            setOriginB({ ...originB, minutes: Number(e.target.value) })
                          }
                          className="flex-1 accent-[#1a73e8]"
                        />
                        <span className="w-8 text-right font-mono font-semibold text-[#202124] dark:text-[#e8eaed]">
                          {originB.minutes}m
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Custom Theme Chips */}
                  <div>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                      Custom Ember Themes
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {customThemes.map((t) => (
                        <span
                          key={t}
                          className="flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#202124] ring-1 ring-slate-300 dark:bg-[#28292c] dark:text-[#e8eaed] dark:ring-[#4a4d51]"
                        >
                          {t}
                          <button
                            type="button"
                            onClick={() =>
                              setCustomThemes((prev) => prev.filter((x) => x !== t))
                            }
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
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
                          placeholder="+ theme"
                          className="w-24 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-[#202124] focus:border-[#1a73e8] focus:outline-none dark:border-[#5f6368] dark:bg-[#28292c] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8]"
                        />
                        <button
                          type="button"
                          onClick={addCustomTheme}
                          className="rounded-full bg-slate-200 p-0.5 text-[#3c4043] hover:bg-slate-300 dark:bg-[#35363a] dark:text-[#e8eaed] dark:hover:bg-[#4a4d51]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Places Source + Vision/Cache Toggles */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px] dark:border-[#3c4043]">
                    <div className="flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5 text-[#5f6368] dark:text-[#9aa0a6]" />
                      <select
                        value={dataSource}
                        onChange={(e) =>
                          setDataSource(e.target.value as DataSourceMode)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-[#202124] dark:border-[#5f6368] dark:bg-[#28292c] dark:text-[#e8eaed]"
                      >
                        <option value="sf-curated">SF Showcase (33)</option>
                        <option value="google-live">
                          Live Google Places {config?.hasGooglePlacesKey ? "✓" : ""}
                        </option>
                        <option value="osm-live">Live OpenStreetMap</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-3 text-[#3c4043] dark:text-[#bdc1c6]">
                      <label className="flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={includeVision}
                          onChange={(e) => setIncludeVision(e.target.checked)}
                          className="accent-[#1a73e8]"
                        />
                        <Eye className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                        Vision
                      </label>
                      <label className="flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={useLocalCache}
                          onChange={(e) => setUseLocalCache(e.target.checked)}
                          className="accent-emerald-600"
                        />
                        <HardDrive className="h-3.5 w-3.5 text-emerald-600 dark:text-[#81c995]" />
                        Cache
                      </label>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowTravelControls(false);
                      runSearch();
                    }}
                    disabled={isRunning}
                    className="w-full rounded-full bg-[#1a73e8] py-1.5 text-xs font-semibold text-white transition hover:bg-[#1765cc] dark:bg-[#8ab4f8] dark:text-[#202124] dark:hover:bg-[#aecbfa]"
                  >
                    Apply & Search Area
                  </button>
                </div>
              )}

              {/* Live Streaming Progress / Error */}
              {statusMessage && (
                <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-[#e8f0fe] px-3 py-2 text-[11px] font-medium text-[#1967d2] dark:bg-[#8ab4f8]/15 dark:text-[#8ab4f8]">
                  <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span>{statusMessage}</span>
                </div>
              )}
              {errorMsg && (
                <div className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#c5221f] dark:border-[#f28b82]/30 dark:bg-[#f28b82]/15 dark:text-[#f28b82]">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Scrollable Results List */}
            <div className="flex-1 overflow-y-auto">
              {/* Stage-3 Ember Decision Brief */}
              {synthesis && (
                <div className="border-b border-slate-200 bg-gradient-to-r from-orange-50/90 via-amber-50/50 to-white px-4 py-3 dark:border-[#3c4043] dark:from-orange-500/12 dark:via-amber-500/6 dark:to-[#202124]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                      <Sparkles className="h-3 w-3" />
                      Ember Decision Brief
                    </span>
                    {runMode === "preview-no-key" && (
                      <button
                        type="button"
                        onClick={() => setShowKeyModal(true)}
                        className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-300"
                      >
                        Preview · Add Key
                      </button>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#202124] dark:text-[#e8eaed]">
                    {synthesis.headline}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#3c4043] dark:text-[#bdc1c6]">
                    {synthesis.comparisonNote}
                  </p>
                  {synthesis.meetupTip && (
                    <div className="mt-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-[#81c995] dark:ring-emerald-500/30">
                      {synthesis.meetupTip}
                    </div>
                  )}
                </div>
              )}

              {/* Results Header & Theme Filter Chips */}
              {analyzedPlaces.length > 0 && (
                <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-sm dark:border-[#3c4043] dark:bg-[#202124]/95">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#202124] dark:text-[#e8eaed]">
                      {visiblePlaces.length} reachable places
                    </span>
                    <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                      Ranked by Muse Ember
                    </span>
                  </div>
                  <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
                    {["All", ...availableThemes].map((themeChip) => (
                      <button
                        key={themeChip}
                        type="button"
                        onClick={() => setActiveGlobalTheme(themeChip)}
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                          activeGlobalTheme === themeChip
                            ? "bg-[#202124] text-white dark:bg-[#e8eaed] dark:text-[#202124]"
                            : "border border-slate-300 bg-white text-[#3c4043] hover:bg-slate-100 dark:border-[#5f6368] dark:bg-[#28292c] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                        }`}
                      >
                        {themeChip}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Place Cards */}
              <div>
                {visiblePlaces.map((place) => (
                  <PlaceCard
                    key={place.id}
                    place={place}
                    isSelected={place.id === selectedPlaceId}
                    isSaved={savedIds.includes(place.id)}
                    isTopPick={place.id === synthesis?.topPickId}
                    originA={originA}
                    originB={originB}
                    onSelect={() => handleSelectPlace(place.id)}
                    onToggleSave={() => toggleSavePlace(place.id)}
                  />
                ))}
              </div>

              {!isRunning && analyzedPlaces.length === 0 && rawPlaces.length === 0 && (
                <div className="px-6 py-12 text-center text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                  <MapPin className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                  Pick a scenario pill at the top or click anywhere on the map to
                  explore network-aware places.
                </div>
              )}
            </div>
          </>
        )}
      </aside>

      {/* Top Floating Google Maps Category / Preset Pills Row */}
      <div
        className="pointer-events-none absolute right-4 top-3.5 z-20 flex items-center justify-between gap-3 transition-all duration-300"
        style={{ left: sidebarOpen ? "426px" : "18px" }}
      >
        {/* Preset Scenario Pills */}
        <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto py-0.5">
          {DEMO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`gmaps-shadow shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                activePresetId === preset.id
                  ? "bg-[#1a73e8] text-white dark:bg-[#8ab4f8] dark:text-[#202124]"
                  : "bg-white text-[#202124] hover:bg-slate-50 dark:border dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#303134]"
              }`}
              title={preset.subtitle}
            >
              {preset.title}
            </button>
          ))}
        </div>

        {/* Top-Right Floating Utility Pills */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          {/* Synchronized Light / Dark Google Maps Mode Toggle */}
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
            className="gmaps-shadow flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#202124] transition hover:bg-slate-50 dark:border dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#303134]"
            title="Switch between Google Maps Light and Dark mode"
          >
            {theme === "light" ? (
              <>
                <Moon className="h-3.5 w-3.5 text-[#5f6368]" />
                <span className="hidden md:inline">Dark</span>
              </>
            ) : (
              <>
                <Sun className="h-3.5 w-3.5 text-[#fdd663]" />
                <span className="hidden md:inline">Light</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSavedOnly((v) => !v);
              setSidebarOpen(true);
            }}
            className={`gmaps-shadow flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
              showSavedOnly
                ? "bg-[#1a73e8] text-white dark:bg-[#8ab4f8] dark:text-[#202124]"
                : "bg-white text-[#202124] hover:bg-slate-50 dark:border dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#303134]"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>Saved ({savedIds.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setShowKeyModal(true)}
            className={`gmaps-shadow flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              hasActiveKey
                ? "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-[#81c995] dark:text-[#202124] dark:hover:bg-[#a8dab5]"
                : "bg-white text-amber-800 ring-1 ring-amber-300 hover:bg-amber-50 dark:bg-[#202124] dark:text-[#fdd663] dark:ring-amber-500/40"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">
              {hasActiveKey ? "Live Muse Ember" : "Add Meta API Key"}
            </span>
          </button>
        </div>
      </div>

      {/* Bottom-Right Floating $10 Budget Ledger */}
      <div className="pointer-events-none absolute bottom-5 right-14 z-20">
        <BudgetLedger
          budget={budget}
          cumulativeFallbackUsd={config?.cumulativeSpendUsd ?? 0}
          mode={runMode}
        />
      </div>

      {/* Runtime MODEL_API_KEY Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="gmaps-shadow-lg w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-[#202124] dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">
                Meta Model API Key (muse-ember-1.0)
              </h2>
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="rounded-full p-1 text-[#5f6368] hover:bg-slate-100 dark:text-[#9aa0a6] dark:hover:bg-[#303134]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5f6368] dark:text-[#9aa0a6]">
              {config?.hasModelApiKey
                ? "MODEL_API_KEY is loaded from .env.local. You can optionally override it for this browser session below."
                : "Paste your Meta Model API key here for this browser session (memory only), or paste it into .env.local and restart the dev server."}
            </p>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Paste Meta Model API key..."
              className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#202124] focus:border-[#1a73e8] focus:outline-none dark:border-[#5f6368] dark:bg-[#303134] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8]"
            />
            <div className="mt-4 flex justify-end gap-2">
              {apiKeyInput && (
                <button
                  type="button"
                  onClick={() => setApiKeyInput("")}
                  className="rounded-full border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-[#3c4043] hover:bg-slate-100 dark:border-[#5f6368] dark:text-[#e8eaed] dark:hover:bg-[#303134]"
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
                className="rounded-full bg-[#1a73e8] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1765cc] dark:bg-[#8ab4f8] dark:text-[#202124] dark:hover:bg-[#aecbfa]"
              >
                Save & Run Live Ember
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
