import type { AutocompleteSuggestion } from "@/lib/types";
import { SF_CURATED_PLACES } from "@/lib/data/sf-places";

interface LocalSpot {
  id: string;
  label: string;
  secondaryText: string;
  aliases: string[];
  lat: number;
  lng: number;
}

const BAY_AREA_HUBS: LocalSpot[] = [
  { id: "hub-mission-dolores", label: "Mission Dolores", secondaryText: "San Francisco, CA", aliases: ["dolores park", "mission"], lat: 37.7596, lng: -122.4269 },
  { id: "hub-mission-valencia", label: "Mission (16th & Valencia)", secondaryText: "San Francisco, CA", aliases: ["valencia", "16th street", "mission district"], lat: 37.7651, lng: -122.4219 },
  { id: "hub-north-beach", label: "North Beach", secondaryText: "San Francisco, CA", aliases: ["washington square", "little italy"], lat: 37.7995, lng: -122.4091 },
  { id: "hub-hayes-valley", label: "Hayes Valley", secondaryText: "San Francisco, CA", aliases: ["patricias green", "octavia"], lat: 37.7764, lng: -122.4242 },
  { id: "hub-soma", label: "SoMa (2nd & Howard)", secondaryText: "San Francisco, CA", aliases: ["south of market", "salesforce", "downtown sf"], lat: 37.7867, lng: -122.3982 },
  { id: "hub-duboce", label: "Duboce Park", secondaryText: "San Francisco, CA", aliases: ["duboce triangle", "castro"], lat: 37.7694, lng: -122.4337 },
  { id: "hub-castro", label: "The Castro", secondaryText: "San Francisco, CA", aliases: ["castro street"], lat: 37.7609, lng: -122.435 },
  { id: "hub-marina", label: "Marina District", secondaryText: "San Francisco, CA", aliases: ["chestnut street", "fort mason", "cow hollow"], lat: 37.8005, lng: -122.4368 },
  { id: "hub-presidio", label: "Presidio Tunnel Tops", secondaryText: "San Francisco, CA", aliases: ["presidio", "crissy field"], lat: 37.8015, lng: -122.4581 },
  { id: "hub-inner-sunset", label: "Inner Sunset (9th & Irving)", secondaryText: "San Francisco, CA", aliases: ["sunset", "golden gate park", "ucsf"], lat: 37.7638, lng: -122.4662 },
  { id: "hub-outer-sunset", label: "Outer Sunset (Ocean Beach)", secondaryText: "San Francisco, CA", aliases: ["judah", "lawton", "ocean beach"], lat: 37.7604, lng: -122.5051 },
  { id: "hub-inner-richmond", label: "Inner Richmond (Clement St)", secondaryText: "San Francisco, CA", aliases: ["richmond", "arguello", "clement"], lat: 37.7829, lng: -122.4638 },
  { id: "hub-noe-valley", label: "Noe Valley (24th St)", secondaryText: "San Francisco, CA", aliases: ["noe", "24th street"], lat: 37.7516, lng: -122.4316 },
  { id: "hub-bernal", label: "Bernal Heights (Cortland Ave)", secondaryText: "San Francisco, CA", aliases: ["bernal", "precita park", "cortland"], lat: 37.7392, lng: -122.4162 },
  { id: "hub-potrero", label: "Potrero Hill (18th St)", secondaryText: "San Francisco, CA", aliases: ["potrero", "dogpatch"], lat: 37.7621, lng: -122.3982 },
  { id: "hub-dogpatch", label: "Dogpatch", secondaryText: "San Francisco, CA", aliases: ["minnesota street", "crane cove"], lat: 37.7576, lng: -122.39 },
  { id: "hub-haight", label: "Haight-Ashbury", secondaryText: "San Francisco, CA", aliases: ["upper haight", "buena vista"], lat: 37.7699, lng: -122.4469 },
  { id: "hub-ferry-building", label: "Ferry Building / Embarcadero", secondaryText: "San Francisco, CA", aliases: ["embarcadero", "fidi", "financial district"], lat: 37.7955, lng: -122.3937 },
  { id: "hub-pacific-heights", label: "Fillmore / Pacific Heights", secondaryText: "San Francisco, CA", aliases: ["pac heights", "fillmore street", "japantown"], lat: 37.7897, lng: -122.434 },
  { id: "hub-oakland-uptown", label: "Uptown Oakland", secondaryText: "Oakland, CA", aliases: ["downtown oakland", "lake merritt", "telegraph"], lat: 37.8085, lng: -122.2704 },
  { id: "hub-oakland-temescal", label: "Temescal", secondaryText: "Oakland, CA", aliases: ["rockridge", "piedmont ave"], lat: 37.8342, lng: -122.2633 },
  { id: "hub-berkeley", label: "Downtown Berkeley / UC Berkeley", secondaryText: "Berkeley, CA", aliases: ["telegraph ave", "north berkeley", "shattuck"], lat: 37.8702, lng: -122.2681 },
  { id: "hub-sausalito", label: "Sausalito Waterfront", secondaryText: "Sausalito, CA", aliases: ["marin", "mill valley"], lat: 37.8565, lng: -122.4793 },
  { id: "hub-burlingame", label: "Downtown Burlingame", secondaryText: "Burlingame, CA", aliases: ["peninsula", "millbrae", "san mateo"], lat: 37.5779, lng: -122.3481 },
];

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function searchLocalBayAreaIndex(
  rawInput: string,
  limit = 5
): AutocompleteSuggestion[] {
  const q = normalize(rawInput);
  if (q.length < 1) return [];

  const allSpots: LocalSpot[] = [
    ...BAY_AREA_HUBS,
    ...SF_CURATED_PLACES.map((p) => ({
      id: `local-${p.id}`,
      label: p.name,
      secondaryText: `${p.neighborhood} · ${p.address}`,
      aliases: [p.neighborhood, p.category, p.address],
      lat: p.lat,
      lng: p.lng,
    })),
  ];

  const scored: Array<{ spot: LocalSpot; score: number }> = [];
  for (const spot of allSpots) {
    const normLabel = normalize(spot.label);
    const normSecondary = normalize(spot.secondaryText);
    const normAliases = spot.aliases.map(normalize);

    let score = 0;
    if (normLabel.startsWith(q)) score = 100;
    else if (normLabel.split(" ").some((w) => w.startsWith(q))) score = 85;
    else if (normAliases.some((a) => a.startsWith(q))) score = 75;
    else if (normLabel.includes(q)) score = 60;
    else if (normSecondary.includes(q) || normAliases.some((a) => a.includes(q)))
      score = 45;

    if (score > 0) {
      // Slightly prefer neighborhood hubs over individual venues for origin picks
      if (spot.id.startsWith("hub-")) score += 8;
      scored.push({ spot, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const seenLabels = new Set<string>();
  const results: AutocompleteSuggestion[] = [];
  for (const { spot } of scored) {
    const key = normalize(spot.label);
    if (seenLabels.has(key)) continue;
    seenLabels.add(key);
    results.push({
      id: spot.id,
      label: spot.label,
      secondaryText: spot.secondaryText,
      source: "local",
      lat: spot.lat,
      lng: spot.lng,
    });
    if (results.length >= limit) break;
  }
  return results;
}
