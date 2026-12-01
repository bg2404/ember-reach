export const ORIGIN_LETTERS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
] as const;

export const MAX_ORIGINS = ORIGIN_LETTERS.length;

export interface OriginColorSpec {
  light: string;
  dark: string;
  outlined: boolean;
}

const SIX_HUES: Array<{ light: string; dark: string }> = [
  { light: "#1a73e8", dark: "#8ab4f8" }, // A / G — Blue
  { light: "#9334e6", dark: "#c58af9" }, // B / H — Purple
  { light: "#007b83", dark: "#78d9ec" }, // C / I — Teal
  { light: "#c2185b", dark: "#ff8bcb" }, // D / J — Magenta
  { light: "#795548", dark: "#d0a58f" }, // E / K — Brown
  { light: "#455a64", dark: "#b0bec5" }, // F / L — Slate
];

export function originIndexFromId(id: string): number {
  const idx = ORIGIN_LETTERS.indexOf(id as (typeof ORIGIN_LETTERS)[number]);
  return idx >= 0 ? idx : 0;
}

export function originColorSpec(indexOrId: number | string): OriginColorSpec {
  const idx =
    typeof indexOrId === "number" ? indexOrId : originIndexFromId(indexOrId);
  const hue = SIX_HUES[idx % SIX_HUES.length];
  return {
    light: hue.light,
    dark: hue.dark,
    outlined: idx >= SIX_HUES.length,
  };
}

export function originHex(indexOrId: number | string, isDark: boolean): string {
  const spec = originColorSpec(indexOrId);
  return isDark ? spec.dark : spec.light;
}

export function originChipCss(
  indexOrId: number | string,
  isDark: boolean
): {
  backgroundColor: string;
  color: string;
  borderColor: string;
  borderWidth: string;
} {
  const spec = originColorSpec(indexOrId);
  const hex = isDark ? spec.dark : spec.light;
  if (spec.outlined) {
    return {
      backgroundColor: isDark ? "#202124" : "#ffffff",
      color: hex,
      borderColor: hex,
      borderWidth: "2px",
    };
  }
  return {
    backgroundColor: hex,
    color: isDark ? "#202124" : "#ffffff",
    borderColor: hex,
    borderWidth: "0px",
  };
}

export function reletterOrigins<T extends { id: string }>(list: T[]): T[] {
  return list.map((item, idx) => ({
    ...item,
    id: ORIGIN_LETTERS[idx] ?? `P${idx + 1}`,
  }));
}

export function originDisplayName(o: { id: string; name?: string }): string {
  const n = o.name?.trim();
  return n && n.length > 0 ? n : o.id;
}

export function originFullLabel(o: {
  id: string;
  name?: string;
  label: string;
}): string {
  const n = o.name?.trim();
  return n && n.length > 0 ? `${n} (${o.label})` : `${o.id} · ${o.label}`;
}
