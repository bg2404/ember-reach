import type { Place } from "@/lib/types";
import { MIAMI_CURATED_PLACES } from "@/lib/data/miami-places";
import { MIAMI_METRO_EXTRA_PLACES } from "@/lib/data/miami-metro-extra";

/**
 * Curated Greater Miami & South Florida showcase dataset (128 venues spanning
 * South Beach, Brickell, Wynwood, Design District, Downtown, Little Havana,
 * Mid-Beach, North Beach/Surfside, Bal Harbour, Aventura, Hollywood,
 * Fort Lauderdale/Las Olas, Little River/MiMo, Allapattah, Doral, Hialeah,
 * Coconut Grove, Coral Gables, Key Biscayne, South Miami, Pinecrest, Kendall,
 * Palmetto Bay & Homestead) enabling instant zero-key judging across wide radii.
 */
export const SF_CURATED_PLACES: Place[] = [
  ...MIAMI_CURATED_PLACES,
  ...MIAMI_METRO_EXTRA_PLACES,
];
export { MIAMI_CURATED_PLACES, MIAMI_METRO_EXTRA_PLACES };
