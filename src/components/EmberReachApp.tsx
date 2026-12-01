"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Info,
  MapPin,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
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
} from "@/lib/types";
import { DEMO_PRESETS } from "@/lib/data/presets";
import { originDisplayName } from "@/lib/origins";
import { haversineKm } from "@/lib/geo/filter";
import { formatUsd } from "@/lib/ember/pricing";
import { MapView } from "@/components/MapView";
import { PlaceCard, PlaceDetailView } from "@/components/PlaceCard";
import { BudgetLedger } from "@/components/BudgetLedger";
import { ReachBar } from "@/components/ReachBar";
import { SettingsMenu } from "@/components/SettingsMenu";

interface ServerConfig {
  hasModelApiKey: boolean;
  model: string;
  hasGooglePlacesKey: boolean;
  budgetCapUsd: number;
  cumulativeSpendUsd: number;
}

export function EmberReachApp() {
  const initial = DEMO_PRESETS[0];

  const [devMode, setDevMode] = useState(false);
  const [demoQueryFlag, setDemoQueryFlag] = useState(false);

  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showReceiptInfo, setShowReceiptInfo] = useState(false);

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [activePresetId, setActivePresetId] = useState<string>(initial.id);
  const [origins, setOrigins] = useState<OriginPin[]>(initial.origins);
  const [placing, setPlacing] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  const [query, setQuery] = useState<string>(initial.query);
  const [customThemes, setCustomThemes] = useState<string[]>(initial.customThemes);
  const [includeVision, setIncludeVision] = useState<boolean>(true);
  const [useLocalCache, setUseLocalCache] = useState<boolean>(true);
  const [dataSource, setDataSource] = useState<DataSourceMode>("google-live");

  const [isochrone, setIsochrone] = useState<IsochroneResponse | null>(null);
  const [rawPlaces, setRawPlaces] = useState<Place[]>([]);
  const [analyzedPlaces, setAnalyzedPlaces] = useState<AnalyzedPlace[]>([]);
  const [synthesis, setSynthesis] = useState<SynthesisSummary | null>(null);
  const [budget, setBudget] = useState<BudgetSummary | null>(null);
  const [runMode, setRunMode] = useState<"live-ember" | "preview-no-key" | null>(
    null
  );

  const [isRunning, setIsRunning] = useState(false);
  const [phase, setPhase] = useState<"idle" | "reach" | "triage" | "synthesis">(
    "idle"
  );
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [hoveredPlaceId, setHoveredPlaceId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [activeFilter, setActiveFilter] = useState<string>("All");

  const searchAbortRef = useRef<AbortController | null>(null);
  const reachAbortRef = useRef<AbortController | null>(null);
  const reachDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const initialTheme =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(initialTheme);
    const params = new URLSearchParams(window.location.search);
    const devParam = params.get("dev");
    const host = window.location.hostname;
    const isLocalhost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local");
    const isDevEnv = process.env.NODE_ENV === "development";
    setDevMode(devParam === "1" || (devParam !== "0" && (isLocalhost || isDevEnv)));
    setDemoQueryFlag(params.get("demo") === "1");
  }, []);

  const updateTheme = useCallback((next: "light" | "dark") => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("emberreach-theme", next);
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2600);
  }, []);

  useEffect(() => {
    if (!placing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlacing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [placing]);

  const hasActiveKey = Boolean(config?.hasModelApiKey || apiKeyInput.trim());

  /**
   * Free, debounced road-network reachability refresh (/api/isochrone only).
   */
  const refreshReach = useCallback(
    (nextOrigins: OriginPin[], markStale = true) => {
      const valid = nextOrigins.filter((o) => o.label.trim().length > 0);
      if (valid.length === 0) return;
      if (reachDebounceRef.current) clearTimeout(reachDebounceRef.current);
      if (markStale) setStale(true);

      reachDebounceRef.current = setTimeout(async () => {
        reachAbortRef.current?.abort();
        const controller = new AbortController();
        reachAbortRef.current = controller;

        try {
          const res = await fetch("/api/isochrone", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ origins: valid }),
            signal: controller.signal,
          });
          if (!res.ok) return;
          const isoData = (await res.json()) as IsochroneResponse;
          setIsochrone(isoData);
        } catch {
          // ignore abort
        }
      }, 350);
    },
    []
  );

  /**
   * Explicit metered search: computes N-way reachability, fetches venues in the
   * full (or best partial) shared zone, and streams Muse Ember analysis.
   */
  const runSearch = useCallback(
    async (overrides?: {
      origins?: OriginPin[];
      query?: string;
      customThemes?: string[];
      includeVision?: boolean;
      useLocalCache?: boolean;
      dataSource?: DataSourceMode;
    }) => {
      if (reachDebounceRef.current) clearTimeout(reachDebounceRef.current);
      reachAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      const rawOrigins = overrides?.origins ?? origins;
      const validOrigins = rawOrigins.filter((o) => o.label.trim().length > 0);
      if (validOrigins.length === 0) return;

      const q = overrides?.query ?? query;
      const themes = overrides?.customThemes ?? customThemes;
      const vision = overrides?.includeVision ?? includeVision;
      const cache = overrides?.useLocalCache ?? useLocalCache;
      const source = overrides?.dataSource ?? dataSource;

      setIsRunning(true);
      setStale(false);
      setPhase("reach");
      setErrorMsg(null);
      setActiveFilter("All");
      setStatusMessage("Computing reachability zone…");

      try {
        const isoRes = await fetch("/api/isochrone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ origins: validOrigins }),
          signal: controller.signal,
        });
        if (!isoRes.ok) {
          throw new Error("Could not compute road-network isochrone");
        }
        const isoData = (await isoRes.json()) as IsochroneResponse;
        setIsochrone(isoData);

        // Pick full intersection if present, else partial overlap zone so user still gets useful spots
        const searchZone = isoData.activeZone ?? isoData.partialZone;
        if (!searchZone) {
          setRawPlaces([]);
          setAnalyzedPlaces([]);
          setSynthesis({
            headline: "No spot works for everyone yet",
            topPickId: "",
            comparisonNote:
              "Try extending travel times or switching to biking so your travel zones overlap.",
            finalists: [],
          });
          setStatusMessage("");
          setPhase("idle");
          setIsRunning(false);
          return;
        }

        setStatusMessage("Finding reachable places…");
        const placesRes = await fetch("/api/places", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            activeZone: searchZone,
            origins: validOrigins,
            dataSource: source,
            query: q,
          }),
          signal: controller.signal,
        });
        if (!placesRes.ok) {
          throw new Error("Could not load venues inside this zone");
        }
        const placesData = (await placesRes.json()) as {
          places: Place[];
          note?: string;
        };
        if (placesData.note) {
          console.debug("[EmberReach]", placesData.note);
        }
        setRawPlaces(placesData.places);
        setAnalyzedPlaces([]);
        setSynthesis(null);

        if (placesData.places.length === 0) {
          setSynthesis({
            headline: "No places match here yet",
            topPickId: "",
            comparisonNote: !config?.hasGooglePlacesKey
              ? "Our richest demo data is in the Bay Area right now."
              : "Try extending travel time or broadening your query.",
            finalists: [],
          });
          setStatusMessage("");
          setPhase("idle");
          setIsRunning(false);
          return;
        }

        setPhase("triage");
        setStatusMessage(
          `Ranking ${placesData.places.length} places with Muse Ember…`
        );

        const analyzeRes = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            places: placesData.places,
            query: q,
            customThemes: themes,
            origins: validOrigins,
            includeVision: vision,
            useLocalCache: cache,
            apiKeyOverride: apiKeyInput.trim() || undefined,
          }),
          signal: controller.signal,
        });

        if (!analyzeRes.ok || !analyzeRes.body) {
          throw new Error("Muse Ember analysis returned an error");
        }

        const reader = analyzeRes.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let sawBatch = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame.split("\n").find((l) => l.startsWith("data: "));
            if (!line) continue;
            const payload = JSON.parse(line.slice(6));
            if (payload.type === "status") {
              if (sawBatch) {
                setPhase("synthesis");
                setStatusMessage("Comparing top finalists…");
              } else if (payload.message) {
                setStatusMessage(payload.message);
              }
            } else if (payload.type === "batch") {
              sawBatch = true;
              if (payload.places) setAnalyzedPlaces(payload.places);
              if (payload.budget) setBudget(payload.budget);
              setStatusMessage(
                `Ranked ${payload.places?.length ?? 0} of ${placesData.places.length} places…`
              );
            } else if (payload.type === "complete") {
              if (payload.places) setAnalyzedPlaces(payload.places);
              if (payload.synthesis) setSynthesis(payload.synthesis);
              if (payload.budget) setBudget(payload.budget);
              if (payload.mode) setRunMode(payload.mode);
              setStatusMessage("");
              setPhase("idle");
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
        setPhase("idle");
      }
    },
    [
      origins,
      query,
      customThemes,
      includeVision,
      useLocalCache,
      dataSource,
      apiKeyInput,
      config?.hasGooglePlacesKey,
    ]
  );

  // Resolve source seamlessly server-side & auto-run once
  const didAutoRun = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const forceDemo = params.get("demo") === "1";

    fetch("/api/config")
      .then((r) => r.json())
      .then((d: ServerConfig) => {
        setConfig(d);
        const preferredSource: DataSourceMode =
          d.hasGooglePlacesKey && !forceDemo ? "google-live" : "sf-curated";
        setDataSource(preferredSource);
        if (!didAutoRun.current) {
          didAutoRun.current = true;
          runSearch({ dataSource: preferredSource });
        }
      })
      .catch(() => {
        if (!didAutoRun.current) {
          didAutoRun.current = true;
          runSearch({ dataSource: "sf-curated" });
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOriginsChange = useCallback(
    (next: OriginPin[], triggerReach = true) => {
      setOrigins(next);
      setActivePresetId("custom");
      if (triggerReach) {
        refreshReach(next, true);
      }
    },
    [refreshReach]
  );

  const labelForDroppedPin = useCallback(
    (lat: number, lng: number) => {
      const pool = analyzedPlaces.length > 0 ? analyzedPlaces : rawPlaces;
      let nearest: { neighborhood: string; distKm: number } | null = null;
      for (const p of pool) {
        const d = haversineKm(lat, lng, p.lat, p.lng);
        if (d <= 0.8 && (!nearest || d < nearest.distKm)) {
          nearest = { neighborhood: p.neighborhood, distKm: d };
        }
      }
      return nearest ? `Near ${nearest.neighborhood}` : "Dropped pin";
    },
    [analyzedPlaces, rawPlaces]
  );

  const handleMapClick = useCallback(
    (lat: number, lng: number) => {
      if (!placing) {
        setSelectedPlaceId(null);
        setSettingsOpen(false);
        setShowReceiptInfo(false);
        return;
      }

      const label = labelForDroppedPin(lat, lng);
      const next = origins.map((o) =>
        o.id === placing ? { ...o, lat, lng, label } : o
      );
      setOrigins(next);
      setActivePresetId("custom");
      setPlacing(null);
      refreshReach(next, true);
    },
    [placing, origins, labelForDroppedPin, refreshReach]
  );

  const applyPreset = (preset: PresetScenario) => {
    setActivePresetId(preset.id);
    setOrigins(preset.origins);
    setPlacing(null);
    setQuery(preset.query);
    setCustomThemes(preset.customThemes);
    setIncludeVision(preset.includeVision);
    setSelectedPlaceId(null);
    setSidebarOpen(true);
    runSearch({
      origins: preset.origins,
      query: preset.query,
      customThemes: preset.customThemes,
      includeVision: preset.includeVision,
      dataSource: demoQueryFlag ? "sf-curated" : dataSource,
    });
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

  // Recovery helpers for Partial / No Overlap
  const missingIds = isochrone?.missingOriginIds ?? [];
  const isPartialOverlap = Boolean(
    origins.length > 1 && isochrone && !isochrone.hasFullOverlap && isochrone.partialZone
  );
  const isNoOverlap = Boolean(
    origins.length > 1 && isochrone && !isochrone.hasFullOverlap && !isochrone.partialZone
  );

  const extendMissingOrigins = (deltaMins: number) => {
    const missingSet = new Set(missingIds);
    const next = origins.map((o) =>
      missingSet.size === 0 || missingSet.has(o.id)
        ? { ...o, minutes: Math.min(45, o.minutes + deltaMins) }
        : o
    );
    setOrigins(next);
    runSearch({ origins: next });
  };

  const switchMissingToBike = () => {
    const missingSet = new Set(missingIds);
    const next: OriginPin[] = origins.map((o) =>
      missingSet.size === 0 || missingSet.has(o.id)
        ? { ...o, mode: o.mode === "pedestrian" ? "bicycle" : "auto" }
        : o
    );
    setOrigins(next);
    runSearch({ origins: next });
  };

  const removeMissingOrigins = () => {
    const missingSet = new Set(missingIds);
    const kept = origins
      .filter((o) => !missingSet.has(o.id))
      .map((o, i) => ({ ...o, id: String.fromCharCode(65 + i) }));
    if (kept.length === 0) return;
    setOrigins(kept);
    runSearch({ origins: kept });
  };

  const filterChips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of analyzedPlaces) {
      for (const t of p.themes) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    const ordered: Array<{ id: string; label: string; count?: number }> = [
      { id: "All", label: "All" },
    ];
    const seen = new Set<string>(["All"]);

    for (const req of customThemes) {
      const c = counts.get(req) ?? 0;
      if (c > 0 && !seen.has(req)) {
        ordered.push({ id: req, label: req, count: c });
        seen.add(req);
      }
    }

    const discovered = Array.from(counts.entries())
      .filter(([t]) => !seen.has(t))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    for (const [t, c] of discovered) {
      ordered.push({ id: t, label: t, count: c });
      seen.add(t);
    }

    if (savedIds.length > 0) {
      ordered.push({ id: "__saved__", label: "Saved", count: savedIds.length });
    }
    return ordered;
  }, [analyzedPlaces, customThemes, savedIds.length]);

  const visiblePlaces = useMemo(() => {
    return analyzedPlaces.filter((p) => {
      if (activeFilter === "__saved__") return savedIds.includes(p.id);
      if (activeFilter !== "All") return p.themes.includes(activeFilter);
      return true;
    });
  }, [analyzedPlaces, activeFilter, savedIds]);

  const mapPlaces = useMemo(() => {
    const analyzedById = new Map(analyzedPlaces.map((p) => [p.id, p]));
    const base =
      rawPlaces.length > 0
        ? rawPlaces.map((p) => analyzedById.get(p.id) ?? p)
        : analyzedPlaces;

    if (activeFilter === "__saved__") {
      return base.filter((p) => savedIds.includes(p.id));
    }
    if (activeFilter !== "All") {
      return base.filter((p) => {
        const ap = analyzedById.get(p.id);
        return ap ? ap.themes.includes(activeFilter) : false;
      });
    }
    return base;
  }, [rawPlaces, analyzedPlaces, activeFilter, savedIds]);

  const finalistIds = useMemo(() => {
    if (synthesis?.finalists?.length) {
      return synthesis.finalists.map((f) => f.placeId);
    }
    return analyzedPlaces.slice(0, 4).map((p) => p.id);
  }, [synthesis, analyzedPlaces]);

  const selectedPlace = useMemo(
    () => analyzedPlaces.find((p) => p.id === selectedPlaceId) ?? null,
    [analyzedPlaces, selectedPlaceId]
  );

  const validOrigins = useMemo(
    () => origins.filter((o) => o.label.trim().length > 0),
    [origins]
  );

  const totalPhotosAnalyzed = useMemo(
    () => (budget?.calls ?? []).reduce((s, c) => s + c.imagesSent, 0),
    [budget]
  );

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-canvas text-fg-1">
      {/* Left Sheet (408px, z-20) */}
      <aside
        className={`absolute bottom-0 left-0 top-0 z-20 flex w-[408px] max-w-[92vw] flex-col border-r border-line bg-surface shadow-e2 transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Edge Collapse Tab */}
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          aria-label={sidebarOpen ? "Collapse side panel" : "Expand side panel"}
          className="er-float absolute -right-6 top-1/2 z-20 flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-r-lg border-l-0 text-fg-3 transition hover:bg-surface-1 hover:text-fg-1"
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
            customThemes={customThemes}
            origins={validOrigins}
            theme={theme}
            isSaved={savedIds.includes(selectedPlace.id)}
            onBack={() => setSelectedPlaceId(null)}
            onToggleSave={() => toggleSavePlace(selectedPlace.id)}
            onNotify={showToast}
          />
        ) : (
          <>
            <ReachBar
              query={query}
              onQueryChange={setQuery}
              customThemes={customThemes}
              onCustomThemesChange={setCustomThemes}
              presets={DEMO_PRESETS}
              onApplyPreset={applyPreset}
              origins={origins}
              missingOriginIds={missingIds}
              onChangeOrigins={handleOriginsChange}
              placing={placing}
              onArmPlacing={setPlacing}
              onSubmitSearch={() => runSearch()}
              isRunning={isRunning}
              theme={theme}
              currentPlaces={analyzedPlaces}
              onSelectVenueDirect={handleSelectPlace}
            />

            {/* 2px Non-Shifting Progress Bar */}
            <div className="h-[2px] w-full shrink-0 overflow-hidden bg-transparent">
              {isRunning && (
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{
                    width:
                      phase === "reach"
                        ? "25%"
                        : phase === "triage"
                          ? "65%"
                          : "92%",
                  }}
                />
              )}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto">
              {errorMsg && (
                <div className="mx-4 mt-3 rounded-xl bg-surface-1 px-4 py-3 text-[13px] text-bad">
                  {errorMsg}
                </div>
              )}

              {/* Partial-Overlap Recovery Callout */}
              {isPartialOverlap && missingIds.length > 0 && (() => {
                const nameOf = (id: string) => {
                  const found = origins.find((o) => o.id === id);
                  return found ? originDisplayName(found) : id;
                };
                const includedNames = (isochrone?.includedOriginIds ?? [])
                  .map(nameOf)
                  .join(", ");
                const missingNames = missingIds.map(nameOf).join(", ");
                return (
                  <div className="mx-4 mt-3 rounded-xl border border-warn/40 bg-surface-1 p-3.5 text-[13px]">
                    <div className="font-medium text-fg-1">
                      {includedNames} overlap · {missingNames} can&apos;t reach it
                      yet
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => extendMissingOrigins(10)}
                        className="h-8 rounded-full bg-primary-tint px-3 text-[13px] font-medium text-on-primary-tint"
                      >
                        Give {missingNames} +10 min
                      </button>
                      <button
                        type="button"
                        onClick={switchMissingToBike}
                        className="h-8 rounded-full border border-outline bg-surface px-3 text-[13px] font-medium text-fg-1 hover:bg-surface-2"
                      >
                        Faster mode for {missingNames}
                      </button>
                      <button
                        type="button"
                        onClick={removeMissingOrigins}
                        className="h-8 rounded-full px-2.5 text-[13px] font-medium text-fg-3 hover:bg-surface-2 hover:text-fg-1"
                      >
                        Search without {missingNames}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Decision Brief Card */}
              {synthesis && (
                <div className="mx-4 mt-3 rounded-xl bg-surface-1 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ember-fg">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Muse Ember</span>
                    </span>
                    {runMode === "preview-no-key" && (
                      <span className="text-xs text-fg-3">Sample ranking</span>
                    )}
                  </div>

                  <h2 className="mt-1 text-base font-medium leading-6 text-fg-1">
                    {synthesis.headline}
                  </h2>
                  <p className="mt-1 line-clamp-3 text-[13px] leading-[18px] text-fg-2">
                    {synthesis.comparisonNote}
                  </p>

                  {synthesis.meetupTip && (
                    <div className="mt-2 flex items-start gap-2 text-[13px] leading-[18px] text-fg-2">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-zone" />
                      <span>{synthesis.meetupTip}</span>
                    </div>
                  )}

                  {isNoOverlap && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => extendMissingOrigins(10)}
                        className="h-8 rounded-full bg-primary-tint px-3 text-[13px] font-medium text-on-primary-tint"
                      >
                        +10 min everyone
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next: OriginPin[] = origins.map((o) => ({
                            ...o,
                            mode: "bicycle",
                          }));
                          setOrigins(next);
                          runSearch({ origins: next });
                        }}
                        className="h-8 rounded-full border border-outline bg-surface px-3 text-[13px] font-medium text-fg-1 hover:bg-surface-2"
                      >
                        Everyone by bike
                      </button>
                    </div>
                  )}

                  {synthesis.topPickId && (
                    <button
                      type="button"
                      onClick={() => handleSelectPlace(synthesis.topPickId)}
                      className="mt-2.5 text-[13px] font-medium text-primary hover:underline"
                    >
                      See top pick →
                    </button>
                  )}
                </div>
              )}

              {/* Results Header & Compact Consumer Receipt Popover */}
              <div className="sticky top-0 z-10 bg-surface/95 px-4 pb-2.5 pt-3 backdrop-blur-xs">
                <div className="relative flex items-center justify-between text-[13px] text-fg-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span>
                      {isRunning && statusMessage
                        ? statusMessage
                        : analyzedPlaces.length > 0
                          ? `${visiblePlaces.length} places · ranked by Muse Ember`
                          : "Reachable places"}
                    </span>
                    {budget && !isRunning && (
                      <button
                        type="button"
                        onClick={() => setShowReceiptInfo((v) => !v)}
                        aria-label="About this Muse Ember search"
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg-1"
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>

                  {showReceiptInfo && budget && (
                    <div className="er-float absolute left-0 top-8 z-30 w-72 rounded-xl p-3 text-xs shadow-e3">
                      <div className="flex items-center justify-between font-medium text-fg-1">
                        <span>Muse Ember summary</span>
                        <button
                          type="button"
                          onClick={() => setShowReceiptInfo(false)}
                          className="text-fg-3 hover:text-fg-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 space-y-1 text-fg-2 tabular-nums">
                        <div>
                          Reviewed {analyzedPlaces.length} places
                          {totalPhotosAnalyzed > 0
                            ? ` and ${totalPhotosAnalyzed} photos`
                            : ""}
                        </div>
                        <div>
                          Prompt cache: {budget.cacheHitPct.toFixed(0)}% ·
                          Estimated compute:{" "}
                          <strong className="font-mono text-fg-1">
                            {formatUsd(budget.runCostUsd)}
                          </strong>
                        </div>
                        <div className="text-fg-3">
                          Cumulative: {formatUsd(budget.cumulativeSpendUsd)} / $10.00
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {analyzedPlaces.length > 0 && (
                  <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
                    {filterChips.map((chip) => {
                      const active = activeFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setActiveFilter(chip.id)}
                          className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-medium tabular-nums transition ${
                            active
                              ? "bg-primary-tint text-on-primary-tint"
                              : "border border-outline bg-surface text-fg-2 hover:bg-surface-1"
                          }`}
                        >
                          {chip.label}
                          {chip.count != null ? ` ${chip.count}` : ""}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Skeleton cards during initial load */}
              {isRunning && analyzedPlaces.length === 0 && (
                <div className="space-y-4 px-4 py-2">
                  {[0, 1, 2, 3].map((k) => (
                    <div key={k} className="flex gap-3 py-2">
                      <div className="flex-1 space-y-2">
                        <div className="h-4 w-3/5 animate-pulse rounded bg-surface-2" />
                        <div className="h-3.5 w-2/5 animate-pulse rounded bg-surface-2" />
                        <div className="h-3.5 w-full animate-pulse rounded bg-surface-2" />
                      </div>
                      <div className="h-[84px] w-[84px] shrink-0 animate-pulse rounded-lg bg-surface-2" />
                    </div>
                  ))}
                </div>
              )}

              {/* Place Cards */}
              <div>
                {visiblePlaces.map((place) => (
                  <PlaceCard
                    key={place.id}
                    place={place}
                    isHovered={place.id === hoveredPlaceId}
                    isSaved={savedIds.includes(place.id)}
                    isTopPick={place.id === synthesis?.topPickId}
                    origins={validOrigins}
                    theme={theme}
                    stale={stale}
                    onSelect={() => handleSelectPlace(place.id)}
                    onHover={(h) => setHoveredPlaceId(h ? place.id : null)}
                    onToggleSave={() => toggleSavePlace(place.id)}
                  />
                ))}
              </div>

              {/* Clean Consumer Empty State (Zero Dev Jargon) */}
              {!isRunning && analyzedPlaces.length === 0 && !isNoOverlap && (
                <div className="px-6 py-10 text-center text-[13px] text-fg-3">
                  <MapPin className="mx-auto mb-2 h-6 w-6 text-fg-off" />
                  <p>No places match here yet.</p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => extendMissingOrigins(5)}
                      className="h-8 rounded-full bg-primary-tint px-3 text-[13px] font-medium text-on-primary-tint"
                    >
                      +5 min travel time
                    </button>
                    {customThemes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomThemes([]);
                          runSearch({ customThemes: [] });
                        }}
                        className="h-8 rounded-full border border-outline px-3 text-[13px] font-medium text-fg-2 hover:bg-surface-1"
                      >
                        Clear must-haves
                      </button>
                    )}
                    {!config?.hasGooglePlacesKey && (
                      <button
                        type="button"
                        onClick={() => applyPreset(DEMO_PRESETS[0])}
                        className="h-8 rounded-full border border-outline px-3 text-[13px] font-medium text-fg-2 hover:bg-surface-1"
                      >
                        Back to San Francisco
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </aside>

      {/* Map Stage beside the Sheet */}
      <main
        className="er-stage isolate absolute bottom-0 right-0 top-0 transition-[left] duration-200"
        style={{ left: sidebarOpen ? "408px" : "0px" }}
      >
        <MapView
          origins={validOrigins}
          isochrone={isochrone}
          places={mapPlaces}
          selectedPlaceId={selectedPlaceId}
          hoveredPlaceId={hoveredPlaceId}
          topPickId={synthesis?.topPickId ?? null}
          finalistIds={finalistIds}
          placing={placing}
          stale={stale}
          isRunning={isRunning}
          theme={theme}
          devMode={devMode}
          onMapClick={handleMapClick}
          onSelectPlace={handleSelectPlace}
          onHoverPlace={setHoveredPlaceId}
          onSearchArea={() => runSearch()}
          onCancelPlacing={() => setPlacing(null)}
        />

        {/* Top Scenario Rail */}
        <div
          className="pointer-events-none absolute left-4 right-[124px] top-2 z-10 overflow-hidden py-1.5"
          style={{
            maskImage:
              "linear-gradient(to right, black calc(100% - 24px), transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to right, black calc(100% - 24px), transparent 100%)",
          }}
        >
          <div className="no-scrollbar pointer-events-auto flex items-center gap-2 overflow-x-auto pr-6">
            {DEMO_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  title={preset.subtitle}
                  className={`flex h-9 shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium transition ${
                    active
                      ? "bg-primary text-on-primary shadow-e2"
                      : "er-float text-fg-1 hover:bg-surface-1"
                  }`}
                >
                  {preset.chipLabel || preset.title}
                </button>
              );
            })}
          </div>
        </div>

        {/* Top-Right Controls: Theme Toggle Only (Settings only when ?dev=1) */}
        <div className="pointer-events-none absolute right-4 top-3 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={() => updateTheme(theme === "light" ? "dark" : "light")}
            aria-label={
              theme === "light" ? "Switch to dark mode" : "Switch to light mode"
            }
            title={theme === "light" ? "Dark mode" : "Light mode"}
            className="er-float pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full text-fg-2 transition hover:bg-surface-1 hover:text-fg-1"
          >
            {theme === "light" ? (
              <Moon className="h-4.5 w-4.5" />
            ) : (
              <Sun className="h-4.5 w-4.5 text-star" />
            )}
          </button>

          {devMode && (
            <div className="pointer-events-auto relative">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-label="Open developer settings"
                title="Developer settings"
                className="er-float relative flex h-10 w-10 items-center justify-center rounded-full text-fg-2 transition hover:bg-surface-1 hover:text-fg-1"
              >
                <SlidersHorizontal className="h-4.5 w-4.5" />
                <span
                  className={`absolute right-2 top-2 h-2 w-2 rounded-full ring-2 ring-surface ${
                    hasActiveKey ? "bg-good" : "bg-warn"
                  }`}
                />
              </button>

              <SettingsMenu
                open={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                theme={theme}
                onThemeChange={updateTheme}
                hasActiveKey={hasActiveKey}
                hasGooglePlacesKey={Boolean(config?.hasGooglePlacesKey)}
                dataSource={dataSource}
                onDataSourceChange={(src) => {
                  setDataSource(src);
                  setSettingsOpen(false);
                  runSearch({ dataSource: src });
                }}
                includeVision={includeVision}
                onIncludeVisionChange={setIncludeVision}
                useLocalCache={useLocalCache}
                onUseLocalCacheChange={setUseLocalCache}
                onOpenApiKeyModal={() => setShowKeyModal(true)}
              />
            </div>
          )}
        </div>

        {/* Full Budget Ledger Pill (shown in ?dev=1 mode) */}
        {devMode && (
          <div className="pointer-events-none absolute bottom-10 right-16 z-20">
            <BudgetLedger
              budget={budget}
              cumulativeFallbackUsd={config?.cumulativeSpendUsd ?? 0}
              mode={runMode}
              onOpenApiKey={() => setShowKeyModal(true)}
            />
          </div>
        )}
      </main>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-40 -translate-x-1/2">
          <div className="rounded-full bg-fg-1 px-4 py-2 text-[13px] font-medium text-surface shadow-e3">
            {toastMsg}
          </div>
        </div>
      )}

      {/* Developer API Key Override Modal (?dev=1 only) */}
      {devMode && showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[--er-scrim] p-4 backdrop-blur-xs">
          <div className="er-float w-full max-w-md rounded-2xl p-5 shadow-e3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-fg-1">
                Meta Model API key
              </h2>
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                aria-label="Close modal"
                className="flex h-8 w-8 items-center justify-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-[13px] leading-5 text-fg-3">
              Override MODEL_API_KEY for this browser session (memory only).
            </p>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Paste Meta Model API key…"
              className="mt-3 h-10 w-full rounded-lg border border-outline bg-surface-1 px-3 font-mono text-[13px] text-fg-1 placeholder:text-fg-off focus:border-primary focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              {apiKeyInput && (
                <button
                  type="button"
                  onClick={() => setApiKeyInput("")}
                  className="h-9 rounded-full px-3.5 text-[13px] font-medium text-fg-2 hover:bg-surface-2"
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
                className="h-9 rounded-full bg-primary px-4 text-[13px] font-medium text-on-primary transition hover:bg-primary-hover"
              >
                Save & search
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
