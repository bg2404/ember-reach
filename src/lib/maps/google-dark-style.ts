/**
 * Authentic Google Maps Dark Mode palette (#242f3e land, #17263c water,
 * #263c3f parks, #38414e roads, #746855 highways, #d59563 locality labels).
 */
export const GOOGLE_MAPS_DARK_STYLES = [
  { elementType: "geometry", stylers: [{ color: "#242f3e" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#242f3e" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#746855" }] },
  {
    featureType: "administrative.locality",
    elementType: "labels.text.fill",
    stylers: [{ color: "#d59563" }],
  },
  {
    featureType: "poi",
    elementType: "labels.text.fill",
    stylers: [{ color: "#d59563" }],
  },
  {
    featureType: "poi.park",
    elementType: "geometry",
    stylers: [{ color: "#263c3f" }],
  },
  {
    featureType: "poi.park",
    elementType: "labels.text.fill",
    stylers: [{ color: "#6b9a76" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#38414e" }],
  },
  {
    featureType: "road",
    elementType: "geometry.stroke",
    stylers: [{ color: "#212a37" }],
  },
  {
    featureType: "road",
    elementType: "labels.text.fill",
    stylers: [{ color: "#9ca5b3" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry",
    stylers: [{ color: "#746855" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry.stroke",
    stylers: [{ color: "#1f2835" }],
  },
  {
    featureType: "road.highway",
    elementType: "labels.text.fill",
    stylers: [{ color: "#f3d19c" }],
  },
  {
    featureType: "transit",
    elementType: "geometry",
    stylers: [{ color: "#2f3948" }],
  },
  {
    featureType: "transit.station",
    elementType: "labels.text.fill",
    stylers: [{ color: "#d59563" }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#17263c" }],
  },
  {
    featureType: "water",
    elementType: "labels.text.fill",
    stylers: [{ color: "#515c6d" }],
  },
  {
    featureType: "water",
    elementType: "labels.text.stroke",
    stylers: [{ color: "#17263c" }],
  },
];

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
 * Transforms OpenFreeMap's Liberty vector style into Google Maps' modern Light Mode
 * palette (#f1f3f4 land, #aadaff water, #c3ecb2/#ceead6 parks, #ffffff streets with
 * #dadce0 casings, #fde293/#fbbc04 highways, #3c4043 crisp labels).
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
      } else if (id.includes("residential") || id.includes("sand") || id.includes("ice")) {
        paint["fill-color"] = "#f1f3f4";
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
      } else if (id.includes("highway") || id.includes("motorway")) {
        paint["text-color"] = "#3c4043";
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

  cachedMapLibreLightStyle = {
    ...style,
    layers: transformedLayers,
  };
  return cachedMapLibreLightStyle;
}

/**
 * Transforms OpenFreeMap's Liberty vector style into the authentic Google Maps
 * Dark Mode color palette (#242f3e land, #17263c water, #263c3f parks,
 * #38414e roads, #746855 highways, #d59563 locality labels).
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
      paint["raster-opacity"] = 0.08;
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
        paint["fill-outline-color"] = "#1e2734";
      } else if (id.includes("aeroway")) {
        paint["fill-color"] = "#2b3646";
      } else if (id.includes("hospital") || id.includes("school")) {
        paint["fill-color"] = "#2b3748";
      } else if (id.includes("residential") || id.includes("sand") || id.includes("ice")) {
        paint["fill-color"] = "#212b38";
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
        paint["line-color"] = "#1d2633";
      } else if (id.includes("motorway") || id.includes("trunk")) {
        paint["line-color"] = "#746855";
      } else if (id.includes("primary") || id.includes("secondary") || id.includes("tertiary")) {
        paint["line-color"] = "#4a5768";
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
        paint["text-color"] = "#82b48e";
        paint["text-halo-color"] = "#1f3033";
      } else if (id.includes("highway") || id.includes("motorway")) {
        paint["text-color"] = "#f3d19c";
        paint["text-halo-color"] = "#1f2835";
      } else if (id.includes("place") || id.includes("city") || id.includes("town") || id.includes("suburb") || id.includes("neighbourhood")) {
        paint["text-color"] = "#d59563";
        paint["text-halo-color"] = "#1e2734";
        paint["text-halo-width"] = 1.5;
      } else if (id.includes("poi")) {
        paint["text-color"] = "#c9a47c";
        paint["text-halo-color"] = "#1e2734";
      } else {
        paint["text-color"] = "#a8b3c2";
        paint["text-halo-color"] = "#1e2734";
        paint["text-halo-width"] = 1.2;
      }
    }

    return { ...layer, paint };
  });

  cachedMapLibreDarkStyle = {
    ...style,
    layers: transformedLayers,
  };
  return cachedMapLibreDarkStyle;
}
