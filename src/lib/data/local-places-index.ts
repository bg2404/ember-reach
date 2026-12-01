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

const MIAMI_HUBS: LocalSpot[] = [
  { id: "hub-miami-south-beach", label: "South Beach (Ocean Dr)", secondaryText: "Miami Beach, FL", aliases: ["sobe", "ocean drive", "miami beach", "art deco"], lat: 25.7806, lng: -80.1304 },
  { id: "hub-miami-south-pointe", label: "South Pointe Park", secondaryText: "Miami Beach, FL", aliases: ["south pointe", "south of fifth", "sofi"], lat: 25.7689, lng: -80.1329 },
  { id: "hub-miami-sunset-harbour", label: "Sunset Harbour", secondaryText: "Miami Beach, FL", aliases: ["lincoln road", "miami beach"], lat: 25.7946, lng: -80.1436 },
  { id: "hub-miami-mid-beach", label: "Mid-Beach / Faena District", secondaryText: "Miami Beach, FL", aliases: ["collins ave", "faena", "fontainebleau"], lat: 25.8075, lng: -80.1243 },
  { id: "hub-miami-north-beach", label: "North Beach / Surfside", secondaryText: "Miami Beach, FL", aliases: ["surfside", "bal harbour", "nobe"], lat: 25.862, lng: -80.1235 },
  { id: "hub-miami-brickell", label: "Brickell", secondaryText: "Miami, FL", aliases: ["brickell city centre", "mary brickell", "downtown"], lat: 25.7651, lng: -80.1932 },
  { id: "hub-miami-brickell-key", label: "Brickell Key", secondaryText: "Miami, FL", aliases: ["brickell bay", "claughton island"], lat: 25.7684, lng: -80.1856 },
  { id: "hub-miami-downtown", label: "Downtown Miami / Bayfront", secondaryText: "Miami, FL", aliases: ["bayfront park", "bayside", "flagler"], lat: 25.7743, lng: -80.1903 },
  { id: "hub-miami-wynwood", label: "Wynwood Walls", secondaryText: "Miami, FL", aliases: ["wynwood", "nw 2nd ave", "arts district"], lat: 25.8011, lng: -80.1994 },
  { id: "hub-miami-midtown", label: "Midtown Miami", secondaryText: "Miami, FL", aliases: ["midtown", "edgewater"], lat: 25.8089, lng: -80.1935 },
  { id: "hub-miami-design-district", label: "Miami Design District", secondaryText: "Miami, FL", aliases: ["design district", "buena vista"], lat: 25.8135, lng: -80.1924 },
  { id: "hub-miami-edgewater", label: "Edgewater", secondaryText: "Miami, FL", aliases: ["margaret pace park", "biscayne"], lat: 25.7985, lng: -80.1874 },
  { id: "hub-miami-little-havana", label: "Little Havana (Calle Ocho)", secondaryText: "Miami, FL", aliases: ["calle ocho", "sw 8th st", "domino park", "cuban"], lat: 25.7655, lng: -80.2195 },
  { id: "hub-miami-coconut-grove", label: "Coconut Grove", secondaryText: "Miami, FL", aliases: ["the grove", "cocowalk", "peacock park"], lat: 25.7271, lng: -80.2416 },
  { id: "hub-miami-coral-gables", label: "Coral Gables (Miracle Mile)", secondaryText: "Coral Gables, FL", aliases: ["miracle mile", "gables", "university of miami"], lat: 25.7498, lng: -80.2587 },
  { id: "hub-miami-key-biscayne", label: "Key Biscayne", secondaryText: "Key Biscayne, FL", aliases: ["crandon park", "rickenbacker", "virginia key"], lat: 25.6937, lng: -80.1628 },
  { id: "hub-miami-little-river", label: "Little River / MiMo", secondaryText: "Miami, FL", aliases: ["little haiti", "mimo", "upper eastside"], lat: 25.8442, lng: -80.1912 },
  { id: "hub-miami-allapattah", label: "Allapattah", secondaryText: "Miami, FL", aliases: ["rubell museum", "health district"], lat: 25.8005, lng: -80.2191 },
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
    ...MIAMI_HUBS,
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
