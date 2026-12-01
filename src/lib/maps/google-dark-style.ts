interface RawMapLibreStyle {
  layers: Array<{
    id: string;
    type: string;
    "source-layer"?: string;
    paint?: Record<string, unknown>;
  }>;
  [key: string]: unknown;
}

let baseLibertyPromise: Promise<RawMapLibreStyle> | null = null;
let cachedMapLibreLightStyle: Record<string, unknown> | null = null;
let cachedMapLibreDarkStyle: Record<string, unknown> | null = null;

function fetchBaseLibertyStyle(): Promise<RawMapLibreStyle> {
  if (!baseLibertyPromise) {
    baseLibertyPromise = fetch("https://tiles.openfreemap.org/styles/liberty").then(
      (r) => r.json() as Promise<RawMapLibreStyle>
    );
  }
  return baseLibertyPromise;
}

/**
 * Recolours OpenFreeMap Liberty into Google Maps' modern Light palette
 * (#f1f3f4 land, #9cc0f9 water, #ceead6 parks, #ffffff streets, #fdd663 highways).
 */
export async function getGoogleLightMapLibreStyle(): Promise<Record<string, unknown>> {
  if (cachedMapLibreLightStyle) return cachedMapLibreLightStyle;

  const style = await fetchBaseLibertyStyle();

  const transformedLayers = style.layers.map((layer) => {
    const id = layer.id.toLowerCase();
    const sl = (layer["source-layer"] || "").toLowerCase();
    const paint = { ...(layer.paint || {}) };

    if (layer.type === "background") {
      paint["background-color"] = "#f1f3f4";
    } else if (layer.type === "raster" && id.includes("natural_earth")) {
      paint["raster-opacity"] = 0.06;
    } else if (layer.type === "fill") {
      if (sl === "water" || id.includes("water")) {
        paint["fill-color"] = "#9cc0f9";
      } else if (
        sl === "park" ||
        id.includes("park") ||
        id.includes("wood") ||
        id.includes("grass") ||
        id.includes("pitch") ||
        id.includes("wetland")
      ) {
        paint["fill-color"] = "#ceead6";
        if ("fill-outline-color" in paint) paint["fill-outline-color"] = "#a8dab5";
      } else if (id.includes("cemetery")) {
        paint["fill-color"] = "#d5ecd9";
      } else if (sl === "building" || id.includes("building")) {
        paint["fill-color"] = "#e8eaed";
        paint["fill-outline-color"] = "#dadce0";
      } else if (id.includes("hospital")) {
        paint["fill-color"] = "#fce8e6";
      } else if (id.includes("school")) {
        paint["fill-color"] = "#eef1f4";
      } else if (id.includes("aeroway")) {
        paint["fill-color"] = "#e4e7eb";
      } else {
        paint["fill-color"] = "#f1f3f4";
      }
    } else if (layer.type === "fill-extrusion") {
      paint["fill-extrusion-color"] = "#e8eaed";
      paint["fill-extrusion-opacity"] = 0.65;
    } else if (layer.type === "line") {
      if (sl === "waterway" || id.includes("water")) {
        paint["line-color"] = "#9cc0f9";
      } else if (id.includes("motorway") && id.includes("casing")) {
        paint["line-color"] = "#e8a838";
      } else if (id.includes("trunk") && id.includes("casing")) {
        paint["line-color"] = "#e8b954";
      } else if (id.includes("casing")) {
        paint["line-color"] = "#dadce0";
      } else if (id.includes("motorway")) {
        paint["line-color"] = "#fdd663";
      } else if (id.includes("trunk")) {
        paint["line-color"] = "#fde293";
      } else if (id.includes("primary") || id.includes("secondary") || id.includes("tertiary")) {
        paint["line-color"] = "#ffffff";
      } else if (id.includes("rail") || id.includes("transit")) {
        paint["line-color"] = "#bdc1c6";
      } else if (id.includes("boundary")) {
        paint["line-color"] = "#9aa0a6";
      } else if (id.includes("park")) {
        paint["line-color"] = "#a8dab5";
      } else if (id.includes("path") || id.includes("pedestrian")) {
        paint["line-color"] = "#e0e3e7";
      } else {
        paint["line-color"] = "#ffffff";
      }
    } else if (layer.type === "symbol") {
      if (id.includes("water")) {
        paint["text-color"] = "#4285f4";
        paint["text-halo-color"] = "#e8f0fe";
      } else if (id.includes("park")) {
        paint["text-color"] = "#188038";
        paint["text-halo-color"] = "#ffffff";
      } else if (id.includes("place") || id.includes("city") || id.includes("town") || id.includes("suburb") || id.includes("neighbourhood")) {
        paint["text-color"] = "#3c4043";
        paint["text-halo-color"] = "#ffffff";
        paint["text-halo-width"] = 1.6;
      } else {
        paint["text-color"] = "#5f6368";
        paint["text-halo-color"] = "#ffffff";
        paint["text-halo-width"] = 1.4;
      }
    }

    return { ...layer, paint };
  });

  cachedMapLibreLightStyle = { ...style, layers: transformedLayers };
  return cachedMapLibreLightStyle;
}

/**
 * Recolours OpenFreeMap Liberty into a modern Google Maps Dark consumer palette
 * (slate-blue land #242f3e, navy water #17263c, forest parks #263c3f, cool-grey
 * roads & highways #38414e/#465264/#5b6779, near-white labels #d5d9e0 — no tan/orange).
 */
export async function getGoogleDarkMapLibreStyle(): Promise<Record<string, unknown>> {
  if (cachedMapLibreDarkStyle) return cachedMapLibreDarkStyle;

  const style = await fetchBaseLibertyStyle();

  const transformedLayers = style.layers.map((layer) => {
    const id = layer.id.toLowerCase();
    const sl = (layer["source-layer"] || "").toLowerCase();
    const paint = { ...(layer.paint || {}) };

    if (layer.type === "background") {
      paint["background-color"] = "#242f3e";
    } else if (layer.type === "raster" && id.includes("natural_earth")) {
      paint["raster-opacity"] = 0.06;
    } else if (layer.type === "fill") {
      if (sl === "water" || id.includes("water")) {
        paint["fill-color"] = "#17263c";
      } else if (
        sl === "park" ||
        id.includes("park") ||
        id.includes("wood") ||
        id.includes("grass") ||
        id.includes("pitch") ||
        id.includes("cemetery") ||
        id.includes("wetland")
      ) {
        paint["fill-color"] = "#263c3f";
        if ("fill-outline-color" in paint) paint["fill-outline-color"] = "#2e4a4d";
      } else if (sl === "building" || id.includes("building")) {
        paint["fill-color"] = "#2c3747";
        paint["fill-outline-color"] = "#1f2835";
      } else if (id.includes("aeroway") || id.includes("hospital") || id.includes("school")) {
        paint["fill-color"] = "#2b3646";
      } else {
        paint["fill-color"] = "#242f3e";
      }
    } else if (layer.type === "fill-extrusion") {
      paint["fill-extrusion-color"] = "#2d3a4b";
      paint["fill-extrusion-opacity"] = 0.7;
    } else if (layer.type === "line") {
      if (sl === "waterway" || id.includes("water")) {
        paint["line-color"] = "#17263c";
      } else if (id.includes("casing")) {
        paint["line-color"] = "#1f2835";
      } else if (id.includes("motorway") || id.includes("trunk")) {
        paint["line-color"] = "#5b6779";
      } else if (id.includes("primary") || id.includes("secondary") || id.includes("tertiary")) {
        paint["line-color"] = "#465264";
      } else if (id.includes("rail") || id.includes("transit")) {
        paint["line-color"] = "#3b4859";
      } else if (id.includes("boundary")) {
        paint["line-color"] = "#4b5a6e";
      } else if (id.includes("park")) {
        paint["line-color"] = "#2f4d50";
      } else if (id.includes("path") || id.includes("pedestrian")) {
        paint["line-color"] = "#313d4d";
      } else {
        paint["line-color"] = "#38414e";
      }
    } else if (layer.type === "symbol") {
      if (id.includes("water")) {
        paint["text-color"] = "#6b829e";
        paint["text-halo-color"] = "#17263c";
      } else if (id.includes("park")) {
        paint["text-color"] = "#81c995";
        paint["text-halo-color"] = "#263c3f";
      } else if (id.includes("highway") || id.includes("motorway")) {
        paint["text-color"] = "#c5cbd5";
        paint["text-halo-color"] = "#242f3e";
      } else if (id.includes("place") || id.includes("city") || id.includes("town") || id.includes("suburb") || id.includes("neighbourhood")) {
        paint["text-color"] = "#d5d9e0";
        paint["text-halo-color"] = "#242f3e";
        paint["text-halo-width"] = 1.5;
      } else if (id.includes("poi")) {
        paint["text-color"] = "#9aa5b4";
        paint["text-halo-color"] = "#242f3e";
      } else {
        paint["text-color"] = "#9aa5b4";
        paint["text-halo-color"] = "#242f3e";
        paint["text-halo-width"] = 1.2;
      }
    }

    return { ...layer, paint };
  });

  cachedMapLibreDarkStyle = { ...style, layers: transformedLayers };
  return cachedMapLibreDarkStyle;
}
