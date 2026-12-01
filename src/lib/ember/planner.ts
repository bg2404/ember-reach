import type {
  OriginPin,
  PresetScenario,
  TravelMode,
  UsageRecord,
} from "@/lib/types";
import { MAX_ORIGINS, reletterOrigins } from "@/lib/origins";
import { callMuseEmberJson, getMetaApiConfig } from "@/lib/ember/client";
import { readLedger } from "@/lib/ember/cache";
import { resolveLocationQuery } from "@/lib/geo/resolve-location";

export const PLANNER_CACHE_KEY = "ember-planner-v1";

/**
 * Byte-stable developer prompt (>1,200 tokens) so Meta Muse Ember caches the
 * planner prefix at $0.004/1M cached input across every natural-language turn.
 */
export const PLANNER_DEVELOPER_PROMPT = `You are EmberReach's geospatial intent planner powered by Meta Muse Ember.
Your job is to convert a user's natural-language request (either a live search or a new saved preset) into a structured state edit against the current roster of people/origins, venue query, and must-have themes.

=== CORE RULES ===
1. Choose originsAction carefully:
   - "keep": The user is ONLY changing the venue vibe, cuisine, atmosphere, or must-haves (e.g. "quiet sunlit cafe with outlets and cafecito", "actually let's do rooftop sushi instead", "add dog friendly"). NEVER change, clear, or invent people/origins when originsAction is "keep". Leave people=[] and edits=[].
   - "replace": The user explicitly supplies a complete new roster of 1 to 12 people/locations (e.g. "Jason in South Beach, Lucia in Little Havana, 15m drive, candlelit wine bar", "Me walking 15 min from Wynwood looking for coffee", "Solo lunch near Brickell"). Put each person in people=[...] and edits=[].
   - "patch": The user asks for a relative modification to the current roster (e.g. "add Raul driving 20 min from Key Biscayne", "switch Lucia to biking", "give Jason 25 minutes", "move Lucia to Coral Gables", "remove Dre", "switch everyone to walking"). Put each mutation in edits=[...] and people=[].
     * For "switch everyone to walking" or "give everyone 20 min", emit one "update" edit per existing origin ID in currentOrigins.
     * Each edit.target MUST match an existing origin's id ("A", "B", ...) or exact name ("Lucia", "Jason").

2. Travel modes & time budgets:
   - Map "walk/walking/on foot" -> "pedestrian".
   - Map "bike/biking/cycling/scooter" -> "bicycle".
   - Map "drive/driving/car/uber/ride" -> "auto".
   - If the user states a group default (e.g. "15m drive" at the end), apply it to every person in that clause who didn't specify their own mode/minutes.
   - If mode or minutes is NOT mentioned for a person:
     * On "patch" update: set mode=null / minutes=null so existing values are preserved.
     * On "patch" add or "replace": set mode=null / minutes=null and the server will apply sensible defaults (pedestrian 15m, or inheriting the roster's mode/minutes).
   - Never fabricate coordinates; only output clean locationQuery strings (e.g. "South Beach, Miami", "Little Havana, Miami", "Brickell", "SoHo, New York").

3. Venue preference (query) and must-have tags (customThemes):
   - If the user's message is ONLY an origin edit (e.g. "add Raul driving 20 min from Key Biscayne", "switch Lucia to biking", "remove Dre"), set query=null and customThemes=null so the app preserves the user's current venue search and themes untouched!
   - If the user's message refines or replaces the vibe (e.g. "candlelit wine bar with easy conversation", "actually rooftop tacos instead"), output the clean final venue search description in query (max 250 chars) and 2-4 crisp 1-3 word theme tags in customThemes (e.g. ["Candlelit", "Great Wine", "Easy Conversation"]).
   - If the user says "also needs outlets" or "add dog friendly", merge the new requirement into the existing query and customThemes.
   - If the user supplies a fresh roster with NO venue preference at all (e.g. "Jason in South Beach and Lucia in Brickell"), set query="Great places to meet" and customThemes=[].

4. Preset metadata (preset field):
   - When intent === "preset", ALWAYS fill preset with a subtle, tasteful 1-2 word chipLabel (e.g. "Late Ramen", "Date", "Rooftop", "Beach", "Coffee", "Sushi", "Nightcap"), a concise title (2-4 words), and a short subtitle (e.g. "15-min drive · Brickell × Wynwood"). Never use cheesy or verbose titles.
   - When intent === "search", set preset=null.

5. intentSummary & question:
   - Always provide a concise 1-line intentSummary (<= 95 chars) summarizing what was understood (e.g. "Jason (South Beach) & Lucia (Little Havana) · 15m drive · Candlelit wine bar").
   - Set question=null unless the request is genuinely impossible/contradictory (e.g. trying to remove a person who doesn't exist).

=== FEW-SHOT EXAMPLES ===
Example 1 (search, vibe-only):
Input: "Quiet sunlit cafe with outlets and cafecito"
Output: originsAction="keep", people=[], edits=[], query="Quiet sunlit cafe with reliable Wi-Fi, power outlets, and cafecito", customThemes=["Outlets & Wi-Fi", "Sunlit", "Good Coffee"], preset=null, intentSummary="Updated vibe · Quiet sunlit cafe with outlets & cafecito", question=null

Example 2 (search, full replace):
Input: "Jason in South Beach, Lucia in Little Havana, 15m drive, candlelit wine bar with easy conversation"
Output: originsAction="replace", people=[{name:"Jason",locationQuery:"South Beach, Miami",mode:"auto",minutes:15},{name:"Lucia",locationQuery:"Little Havana, Miami",mode:"auto",minutes:15}], edits=[], query="Candlelit wine bar with warm lighting and easy conversation", customThemes=["Date Night","Great Wine","Easy Conversation"], preset=null, intentSummary="Jason (South Beach) & Lucia (Little Havana) · 15m drive · Candlelit wine bar", question=null

Example 3 (search, relative patch):
Input: "Add Raul driving 20 min from Key Biscayne"
Output: originsAction="patch", people=[], edits=[{op:"add",target:null,name:"Raul",locationQuery:"Key Biscayne, Miami",mode:"auto",minutes:20}], query=null, customThemes=null, preset=null, intentSummary="Added Raul from Key Biscayne (20m drive)", question=null

Example 4 (search, mode change):
Input: "Switch Lucia to biking and give her 25 min"
Output: originsAction="patch", people=[], edits=[{op:"update",target:"Lucia",name:null,locationQuery:null,mode:"bicycle",minutes:25}], query=null, customThemes=null, preset=null, intentSummary="Updated Lucia to 25m bike", question=null

Example 5 (preset creation):
Input (intent="preset"): "Late night ramen or izakaya with Jason in Brickell and Lucia in Wynwood"
Output: originsAction="replace", people=[{name:"Jason",locationQuery:"Brickell, Miami",mode:"auto",minutes:15},{name:"Lucia",locationQuery:"Wynwood, Miami",mode:"auto",minutes:15}], edits=[], query="Late-night ramen or lively izakaya with great broth, cocktails, and cozy counter seating", customThemes=["Late Night","Ramen","Cozy Vibe"], preset={chipLabel:"Ramen",title:"Late Ramen",subtitle:"15-min drive · Brickell × Wynwood"}, intentSummary="Created preset Ramen · Jason (Brickell) & Lucia (Wynwood)", question=null

Return ONLY strict JSON matching the schema.`;

export const PLANNER_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: [
    "originsAction",
    "people",
    "edits",
    "query",
    "customThemes",
    "preset",
    "intentSummary",
    "question",
  ],
  properties: {
    originsAction: {
      type: "string",
      enum: ["keep", "replace", "patch"],
    },
    people: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "locationQuery", "mode", "minutes"],
        properties: {
          name: { type: ["string", "null"] },
          locationQuery: { type: "string" },
          mode: {
            type: ["string", "null"],
            enum: ["pedestrian", "bicycle", "auto", null],
          },
          minutes: { type: ["integer", "null"] },
        },
      },
    },
    edits: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["op", "target", "name", "locationQuery", "mode", "minutes"],
        properties: {
          op: { type: "string", enum: ["add", "update", "remove"] },
          target: { type: ["string", "null"] },
          name: { type: ["string", "null"] },
          locationQuery: { type: ["string", "null"] },
          mode: {
            type: ["string", "null"],
            enum: ["pedestrian", "bicycle", "auto", null],
          },
          minutes: { type: ["integer", "null"] },
        },
      },
    },
    query: { type: ["string", "null"] },
    customThemes: {
      type: ["array", "null"],
      items: { type: "string" },
    },
    preset: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["chipLabel", "title", "subtitle"],
      properties: {
        chipLabel: { type: "string" },
        title: { type: "string" },
        subtitle: { type: "string" },
      },
    },
    intentSummary: { type: "string" },
    question: { type: ["string", "null"] },
  },
};

interface RawPlannerOutput {
  originsAction: "keep" | "replace" | "patch";
  people: Array<{
    name: string | null;
    locationQuery: string;
    mode: TravelMode | null;
    minutes: number | null;
  }>;
  edits: Array<{
    op: "add" | "update" | "remove";
    target: string | null;
    name: string | null;
    locationQuery: string | null;
    mode: TravelMode | null;
    minutes: number | null;
  }>;
  query: string | null;
  customThemes: string[] | null;
  preset: {
    chipLabel: string;
    title: string;
    subtitle: string;
  } | null;
  intentSummary: string;
  question: string | null;
}

export interface PlanRequestInput {
  intent: "search" | "preset";
  text: string;
  current: {
    origins: OriginPin[];
    query: string;
    customThemes: string[];
    includeVision?: boolean;
  };
  mapCenter?: { lat: number; lng: number };
  useLocalCache?: boolean;
  apiKeyOverride?: string;
}

export interface PlanIssue {
  person: string;
  locationQuery?: string;
  reason: string;
}

export interface PlanResponsePayload {
  status: "ready" | "needs_input";
  originsAction: "keep" | "replace" | "patch";
  origins: OriginPin[];
  query: string;
  customThemes: string[];
  preset: PresetScenario | null;
  intentSummary: string;
  issues?: PlanIssue[];
  question?: string | null;
  source: "ember" | "heuristic";
  usage: UsageRecord | null;
  cumulativeSpendUsd: number;
}

function clampMinutes(mins: number | null | undefined, fallback: number): number {
  if (typeof mins !== "number" || !Number.isFinite(mins)) return fallback;
  return Math.max(5, Math.min(45, Math.round(mins)));
}

function cleanName(name: string | null | undefined): string | undefined {
  const t = name?.trim();
  if (!t) return undefined;
  return t.slice(0, 32);
}

function findOriginIndexByTarget(origins: OriginPin[], target: string | null): number {
  if (!target) return -1;
  const norm = target.trim().toLowerCase();
  if (!norm) return -1;
  const byId = origins.findIndex((o) => o.id.toLowerCase() === norm);
  if (byId >= 0) return byId;
  const byName = origins.findIndex(
    (o) => (o.name?.trim().toLowerCase() ?? "") === norm
  );
  if (byName >= 0) return byName;
  return origins.findIndex((o) => o.label.toLowerCase().includes(norm));
}

function computeBiasCenter(
  origins: OriginPin[],
  mapCenter?: { lat: number; lng: number }
): { lat: number; lng: number } {
  if (mapCenter && Number.isFinite(mapCenter.lat) && Number.isFinite(mapCenter.lng)) {
    return mapCenter;
  }
  const valid = origins.filter(
    (o) => Number.isFinite(o.lat) && Number.isFinite(o.lng) && o.label.trim().length > 0
  );
  if (valid.length > 0) {
    const lat = valid.reduce((s, o) => s + o.lat, 0) / valid.length;
    const lng = valid.reduce((s, o) => s + o.lng, 0) / valid.length;
    return { lat, lng };
  }
  return { lat: 25.7743, lng: -80.1937 };
}

/**
 * Deterministic zero-key fallback parser when MODEL_API_KEY is absent or a
 * provider call fails — handles common add/remove/mode/vibe prompts cleanly.
 */
function heuristicParse(input: PlanRequestInput): RawPlannerOutput {
  const text = input.text.trim();
  const lower = text.toLowerCase();

  const detectMode = (s: string): TravelMode | null => {
    if (/\b(walk|walking|on foot)\b/i.test(s)) return "pedestrian";
    if (/\b(bike|biking|cycling|bicycle)\b/i.test(s)) return "bicycle";
    if (/\b(drive|driving|car|uber)\b/i.test(s)) return "auto";
    return null;
  };
  const detectMinutes = (s: string): number | null => {
    const m = s.match(/(\d{1,2})\s*(?:-?\s*)?(?:min|mins|minutes|m)\b/i);
    return m ? Number(m[1]) : null;
  };

  // Pattern: "remove <Name>"
  const removeMatch = text.match(/^(?:remove|drop|delete)\s+([a-zA-Z0-9 ]{1,24})$/i);
  if (removeMatch) {
    const target = removeMatch[1].trim();
    return {
      originsAction: "patch",
      people: [],
      edits: [
        {
          op: "remove",
          target,
          name: null,
          locationQuery: null,
          mode: null,
          minutes: null,
        },
      ],
      query: null,
      customThemes: null,
      preset: null,
      intentSummary: `Removed ${target}`,
      question: null,
    };
  }

  // Pattern: "add <Name> ... in/from <Location>"
  const addMatch = text.match(
    /^add\s+([A-Z][a-zA-Z]+)(?:\s+(?:walking|biking|driving|in|from)[^,]*?)?\s+(?:in|from|at)\s+([a-zA-Z0-9\s.'-]{2,60})/i
  );
  if (addMatch) {
    const personName = addMatch[1].trim();
    const loc = addMatch[2].replace(/\b(for|with|and)\b.*$/i, "").trim();
    return {
      originsAction: "patch",
      people: [],
      edits: [
        {
          op: "add",
          target: null,
          name: personName,
          locationQuery: loc,
          mode: detectMode(text),
          minutes: detectMinutes(text),
        },
      ],
      query: null,
      customThemes: null,
      preset: null,
      intentSummary: `Added ${personName} from ${loc}`,
      question: null,
    };
  }

  // Pattern: "switch <Name|everyone> to <mode>"
  const switchMatch = text.match(
    /^(?:switch|change|set)\s+([a-zA-Z]+)\s+to\s+(.+)$/i
  );
  if (switchMatch && (detectMode(text) || detectMinutes(text))) {
    const who = switchMatch[1].trim();
    const mode = detectMode(text);
    const minutes = detectMinutes(text);
    if (who.toLowerCase() === "everyone" || who.toLowerCase() === "all") {
      return {
        originsAction: "patch",
        people: [],
        edits: input.current.origins.map((o) => ({
          op: "update",
          target: o.id,
          name: null,
          locationQuery: null,
          mode,
          minutes,
        })),
        query: null,
        customThemes: null,
        preset: null,
        intentSummary: `Updated everyone${mode ? ` to ${mode}` : ""}${minutes ? ` (${minutes}m)` : ""}`,
        question: null,
      };
    }
    return {
      originsAction: "patch",
      people: [],
      edits: [
        {
          op: "update",
          target: who,
          name: null,
          locationQuery: null,
          mode,
          minutes,
        },
      ],
      query: null,
      customThemes: null,
      preset: null,
      intentSummary: `Updated ${who}`,
      question: null,
    };
  }

  // Pattern: "<Name> in <Location>" pairs (supports comma, "&", "and")
  const pairRegex =
    /\b([A-Z][a-z]+)\s+(?:is\s+)?(?:in|from|at)\s+([A-Z][a-zA-Z\s'-]{2,32}?)(?=,|\s*&\s*|\s+and\s+|\s+with\s+|\s+for\s+|\s+—|\s+-|\s+\d+\s*m|\s*$)/g;
  const pairs: Array<{ name: string; locationQuery: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(text)) !== null) {
    pairs.push({ name: match[1].trim(), locationQuery: match[2].trim() });
  }

  const globalMode = detectMode(text);
  const globalMinutes = detectMinutes(text);
  const inferredThemes: string[] = [];
  if (/wifi|wi-fi|outlet|laptop|work/i.test(lower)) inferredThemes.push("Outlets & Wi-Fi");
  if (/patio|outdoor|garden|rooftop/i.test(lower)) inferredThemes.push("Outdoor Patio");
  if (/quiet|calm|conversation|intimate/i.test(lower)) inferredThemes.push("Easy Conversation");
  if (/cocktail|wine|drinks|bar/i.test(lower)) inferredThemes.push("Great Cocktails");
  if (/date|romantic|candlelit/i.test(lower)) inferredThemes.push("Date Night");
  if (/brunch|pastry|pastries|bakery|coffee|cafecito/i.test(lower)) inferredThemes.push("Good Coffee");
  if (/waterfront|ocean|sunset|bay/i.test(lower)) inferredThemes.push("Waterfront Views");
  if (/late/i.test(lower)) inferredThemes.push("Late Night");

  const deriveChip = () => {
    const words = text
      .replace(/[^a-zA-Z\s]/g, " ")
      .split(/\s+/)
      .filter(
        (w) =>
          w.length > 2 &&
          !/^(the|and|for|with|from|find|spot|place|near|min|drive|walk|bike|jason|lucia)$/i.test(
            w
          )
      );
    const label = words.slice(0, 2).join(" ") || "Custom";
    return label.charAt(0).toUpperCase() + label.slice(1, 18);
  };

  if (pairs.length > 0) {
    return {
      originsAction: "replace",
      people: pairs.map((p) => ({
        name: p.name,
        locationQuery: p.locationQuery,
        mode: globalMode ?? "auto",
        minutes: globalMinutes ?? 18,
      })),
      edits: [],
      query: text,
      customThemes: inferredThemes.slice(0, 4),
      preset:
        input.intent === "preset"
          ? {
              chipLabel: deriveChip(),
              title: deriveChip(),
              subtitle: pairs.map((p) => p.locationQuery).join(" × "),
            }
          : null,
      intentSummary: `${pairs.map((p) => `${p.name} (${p.locationQuery})`).join(" & ")}`,
      question: null,
    };
  }

  // Default: vibe-only refinement (keep origins!)
  return {
    originsAction: "keep",
    people: [],
    edits: [],
    query: text,
    customThemes: inferredThemes.length > 0 ? inferredThemes.slice(0, 4) : null,
    preset:
      input.intent === "preset"
        ? {
            chipLabel: deriveChip(),
            title: deriveChip(),
            subtitle: `${input.current.origins.length} ${
              input.current.origins.length === 1 ? "person" : "people"
            }`,
          }
        : null,
    intentSummary: `Updated search · ${text.slice(0, 65)}`,
    question: null,
  };
}

export async function runNaturalLanguagePlanner(
  input: PlanRequestInput
): Promise<PlanResponsePayload> {
  const { hasKey } = getMetaApiConfig(input.apiKeyOverride);
  const useLocalCache = input.useLocalCache !== false;
  const bias = computeBiasCenter(input.current.origins, input.mapCenter);

  let parsed: RawPlannerOutput;
  let usage: UsageRecord | null = null;
  let source: "ember" | "heuristic" = "heuristic";

  if (hasKey) {
    try {
      const userPayload = JSON.stringify({
        intent: input.intent,
        userText: input.text.trim(),
        currentOrigins: input.current.origins.map((o) => ({
          id: o.id,
          name: o.name?.trim() || null,
          label: o.label,
          mode: o.mode,
          minutes: o.minutes,
        })),
        currentQuery: input.current.query,
        currentThemes: input.current.customThemes,
        regionHint:
          bias.lat > 24 && bias.lat < 27 && bias.lng > -81 && bias.lng < -79
            ? "Greater Miami, FL"
            : "Worldwide",
      });

      const res = await callMuseEmberJson<RawPlannerOutput>({
        stage: "plan",
        developerPrompt: PLANNER_DEVELOPER_PROMPT,
        userContent: `Parse this user request into a state edit:\n${userPayload}`,
        cacheKey: PLANNER_CACHE_KEY,
        effort: "minimal",
        schemaName: "ember_plan_v1",
        jsonSchema: PLANNER_JSON_SCHEMA,
        batchSize: 1,
        imagesSent: 0,
        useLocalCache,
        apiKeyOverride: input.apiKeyOverride,
      });

      parsed = res.data;
      usage = res.usage;
      source = "ember";
    } catch {
      parsed = heuristicParse(input);
      source = "heuristic";
    }
  } else {
    parsed = heuristicParse(input);
  }

  const ledger = await readLedger();
  const baseOrigins = input.current.origins;
  const defaultMode: TravelMode = baseOrigins[0]?.mode ?? "auto";
  const defaultMinutes = baseOrigins[0]?.minutes ?? 18;

  // Apply origins transition
  let nextOrigins: OriginPin[] = baseOrigins.map((o) => ({ ...o }));
  const issues: PlanIssue[] = [];

  if (parsed.originsAction === "replace" && parsed.people.length > 0) {
    const capped = parsed.people.slice(0, MAX_ORIGINS);
    const resolvedList = await Promise.all(
      capped.map(async (p) => {
        const loc = await resolveLocationQuery(p.locationQuery, bias.lat, bias.lng);
        return { p, loc };
      })
    );
    const built: OriginPin[] = [];
    for (const { p, loc } of resolvedList) {
      if (!loc) {
        issues.push({
          person: cleanName(p.name) || "Person",
          locationQuery: p.locationQuery,
          reason: `Could not locate "${p.locationQuery}"`,
        });
      } else {
        built.push({
          id: "A",
          name: cleanName(p.name),
          label: loc.label,
          lat: loc.lat,
          lng: loc.lng,
          mode: p.mode ?? defaultMode,
          minutes: clampMinutes(p.minutes, defaultMinutes),
          reverse: false,
        });
      }
    }
    if (issues.length === 0 && built.length > 0) {
      nextOrigins = reletterOrigins(built);
    }
  } else if (parsed.originsAction === "patch" && parsed.edits.length > 0) {
    // Bind edits against original snapshot indices first
    const removedIndices = new Set<number>();
    const updatedByIdx = new Map<number, OriginPin>();
    const additions: OriginPin[] = [];

    for (const edit of parsed.edits) {
      if (edit.op === "remove") {
        const idx = findOriginIndexByTarget(baseOrigins, edit.target);
        if (idx < 0) {
          issues.push({
            person: edit.target || "Unknown",
            reason: `Could not find "${edit.target}" in the current group`,
          });
        } else {
          removedIndices.add(idx);
        }
      } else if (edit.op === "update") {
        const idx = findOriginIndexByTarget(baseOrigins, edit.target);
        if (idx < 0) {
          issues.push({
            person: edit.target || "Unknown",
            reason: `Could not find "${edit.target}" to update`,
          });
          continue;
        }
        const cur = updatedByIdx.get(idx) ?? { ...baseOrigins[idx] };
        let nextLat = cur.lat;
        let nextLng = cur.lng;
        let nextLabel = cur.label;
        if (edit.locationQuery?.trim()) {
          const loc = await resolveLocationQuery(
            edit.locationQuery,
            bias.lat,
            bias.lng
          );
          if (!loc) {
            issues.push({
              person: cur.name || cur.id,
              locationQuery: edit.locationQuery,
              reason: `Could not locate "${edit.locationQuery}"`,
            });
            continue;
          }
          nextLat = loc.lat;
          nextLng = loc.lng;
          nextLabel = loc.label;
        }
        updatedByIdx.set(idx, {
          ...cur,
          name: edit.name?.trim() ? cleanName(edit.name) : cur.name,
          label: nextLabel,
          lat: nextLat,
          lng: nextLng,
          mode: edit.mode ?? cur.mode,
          minutes:
            edit.minutes != null
              ? clampMinutes(edit.minutes, cur.minutes)
              : cur.minutes,
        });
      } else if (edit.op === "add") {
        if (!edit.locationQuery?.trim()) {
          issues.push({
            person: cleanName(edit.name) || "New person",
            reason: "Missing starting location for new person",
          });
          continue;
        }
        const loc = await resolveLocationQuery(
          edit.locationQuery,
          bias.lat,
          bias.lng
        );
        if (!loc) {
          issues.push({
            person: cleanName(edit.name) || "New person",
            locationQuery: edit.locationQuery,
            reason: `Could not locate "${edit.locationQuery}"`,
          });
          continue;
        }
        additions.push({
          id: "A",
          name: cleanName(edit.name),
          label: loc.label,
          lat: loc.lat,
          lng: loc.lng,
          mode: edit.mode ?? defaultMode,
          minutes: clampMinutes(edit.minutes, defaultMinutes),
          reverse: false,
        });
      }
    }

    const survivors: OriginPin[] = [];
    baseOrigins.forEach((o, idx) => {
      if (!removedIndices.has(idx)) {
        survivors.push(updatedByIdx.get(idx) ?? { ...o });
      }
    });
    const combined = [...survivors, ...additions];
    if (combined.length === 0) {
      issues.push({
        person: "Group",
        reason: "At least one person is required",
      });
    } else if (combined.length > MAX_ORIGINS) {
      issues.push({
        person: "Group",
        reason: `Maximum ${MAX_ORIGINS} people supported`,
      });
    } else if (issues.length === 0) {
      nextOrigins = reletterOrigins(combined);
    }
  }

  const finalQuery =
    parsed.query && parsed.query.trim().length > 0
      ? parsed.query.trim().slice(0, 400)
      : input.current.query || "Great places to meet";

  const finalThemes =
    parsed.customThemes != null
      ? parsed.customThemes
          .map((t) => t.trim())
          .filter((t) => t.length > 0)
          .slice(0, 6)
      : input.current.customThemes;

  if (nextOrigins.length === 0) {
    issues.push({
      person: "Group",
      reason: "Please include at least one starting location.",
    });
  }

  if (issues.length > 0 || (parsed.question && parsed.question.trim().length > 0)) {
    return {
      status: "needs_input",
      originsAction: parsed.originsAction,
      origins: baseOrigins,
      query: input.current.query,
      customThemes: input.current.customThemes,
      preset: null,
      intentSummary:
        parsed.question?.trim() ||
        issues.map((i) => i.reason).join(" · "),
      issues,
      question: parsed.question,
      source,
      usage,
      cumulativeSpendUsd: ledger.cumulativeSpendUsd,
    };
  }

  let builtPreset: PresetScenario | null = null;
  if (input.intent === "preset") {
    const rawChip = parsed.preset?.chipLabel?.trim() || "Custom";
    const chipWords = rawChip.split(/\s+/).slice(0, 2).join(" ");
    const chipLabel = chipWords.slice(0, 20) || "Custom";
    const title = parsed.preset?.title?.trim().slice(0, 40) || chipLabel;
    const subtitle =
      parsed.preset?.subtitle?.trim().slice(0, 80) ||
      nextOrigins.map((o) => o.label).slice(0, 3).join(" × ");
    builtPreset = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      chipLabel,
      subtitle,
      query: finalQuery,
      customThemes: finalThemes,
      origins: nextOrigins,
      includeVision: input.current.includeVision ?? true,
      isCustom: true,
    };
  }

  return {
    status: "ready",
    originsAction: parsed.originsAction,
    origins: nextOrigins,
    query: finalQuery,
    customThemes: finalThemes,
    preset: builtPreset,
    intentSummary:
      parsed.intentSummary?.trim() ||
      `${nextOrigins.length} ${nextOrigins.length === 1 ? "person" : "people"} · ${finalQuery.slice(0, 50)}`,
    source,
    usage,
    cumulativeSpendUsd: ledger.cumulativeSpendUsd,
  };
}
