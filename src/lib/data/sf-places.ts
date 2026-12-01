import type { Place } from "@/lib/types";
import { MIAMI_CURATED_PLACES } from "@/lib/data/miami-places";

/**
 * Curated Greater Miami & South Florida showcase dataset (64 venues spanning
 * South Beach, Brickell, Wynwood, Design District, Downtown, Little Havana,
 * Mid-Beach, North Beach/Surfside, Coconut Grove, Coral Gables & Key Biscayne)
 * enabling instant zero-key judging across wide travel radii.
 */
export const SF_CURATED_PLACES: Place[] = [...MIAMI_CURATED_PLACES];
export { MIAMI_CURATED_PLACES };
