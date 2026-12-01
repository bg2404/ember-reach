import type { AnalyzedPlace, OriginPin, Place } from "@/lib/types";
import { originChipCss, originHex } from "@/lib/origins";

export type PinTier = "dot" | "score" | "top" | "selected";

export function isAnalyzedPlace(p: Place | AnalyzedPlace): p is AnalyzedPlace {
  return typeof (p as AnalyzedPlace).matchScore === "number";
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Shared semantic zone paint for 1..12 origins across Google Maps and MapLibre.
 * Principle: fills are for the shared answer; thin outlines are for inputs.
 */
export function getContourPaint(opts: {
  originId: string;
  index: number;
  total: number;
  isDark: boolean;
  isExcluded: boolean;
  hasFullOverlap: boolean;
}) {
  const color = originHex(opts.index, opts.isDark);
  const outlinedGroup = opts.index >= 6; // G..L dotted

  if (opts.total === 1) {
    return {
      fillColor: color,
      fillOpacity: opts.isDark ? 0.16 : 0.1,
      strokeColor: color,
      strokeOpacity: 0.9,
      strokeWeight: 2,
      dashed: false,
      dotted: false,
    };
  }

  if (opts.isExcluded) {
    return {
      fillColor: color,
      fillOpacity: 0.05,
      strokeColor: color,
      strokeOpacity: 0.92,
      strokeWeight: 2,
      dashed: false,
      dotted: false,
    };
  }

  if (!opts.hasFullOverlap && opts.total >= 2) {
    return {
      fillColor: color,
      fillOpacity: 0.03,
      strokeColor: color,
      strokeOpacity: 0.85,
      strokeWeight: 1.8,
      dashed: false,
      dotted: outlinedGroup,
    };
  }

  if (opts.total <= 3) {
    return {
      fillColor: color,
      fillOpacity: opts.total === 2 ? 0.04 : 0,
      strokeColor: color,
      strokeOpacity: 0.75,
      strokeWeight: 1.5,
      dashed: !outlinedGroup,
      dotted: outlinedGroup,
    };
  }

  return {
    fillColor: color,
    fillOpacity: 0,
    strokeColor: color,
    strokeOpacity: 0.55,
    strokeWeight: 1.25,
    dashed: !outlinedGroup,
    dotted: outlinedGroup,
  };
}

export function getSharedZonePaint(isDark: boolean, isPartial: boolean) {
  if (isPartial) {
    const warn = isDark ? "#fdd663" : "#f29900";
    return {
      fillColor: warn,
      fillOpacity: 0.16,
      strokeColor: warn,
      strokeOpacity: 0.9,
      strokeWeight: 2,
      dashed: true,
    };
  }
  const zone = isDark ? "#81c995" : "#188038";
  return {
    fillColor: zone,
    fillOpacity: isDark ? 0.24 : 0.18,
    strokeColor: zone,
    strokeOpacity: 0.95,
    strokeWeight: 2.5,
    dashed: false,
  };
}

export function pinTier(
  place: Place | AnalyzedPlace,
  selectedPlaceId: string | null,
  topPickId: string | null,
  finalistIds: Set<string>
): PinTier {
  if (place.id === selectedPlaceId) return "selected";
  if (!isAnalyzedPlace(place)) return "dot";
  if (place.id === topPickId) return "top";
  if (finalistIds.has(place.id)) return "score";
  return "dot";
}

export function createPlacePinEl(
  place: Place | AnalyzedPlace,
  onSelect: (id: string) => void,
  onHover: (id: string | null) => void
): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "er-pin";
  btn.dataset.placeId = place.id;
  btn.dataset.tier = "dot";
  btn.dataset.state = "rest";
  btn.dataset.labelVisible = "false";
  btn.dataset.labelSide = "right";
  btn.dataset.stale = "false";

  const score = isAnalyzedPlace(place) ? place.matchScore : null;
  btn.dataset.hasScore = score != null ? "true" : "false";
  btn.setAttribute(
    "aria-label",
    `${place.name}${score != null ? `, ${score}% match` : ""}`
  );

  btn.innerHTML = `
    <span class="er-pin-dot" aria-hidden="true"></span>
    <span class="er-pin-pill" aria-hidden="true">
      <span class="er-pin-sparkle" style="display:none;">✦</span>
      <span class="er-pin-score">${score != null ? score : ""}</span>
    </span>
    <svg class="er-pin-teardrop" viewBox="0 0 28 38" fill="none" aria-hidden="true">
      <path d="M14 1C6.82 1 1 6.82 1 14C1 23.75 14 37 14 37C14 37 27 23.75 27 14C27 6.82 21.18 1 14 1Z" fill="#ea4335" stroke="#ffffff" stroke-width="2"/>
      <circle cx="14" cy="13.5" r="5" fill="#ffffff"/>
    </svg>
    <span class="er-pin-label">${escapeHtml(place.name)}</span>
  `;

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    onSelect(place.id);
  });
  btn.addEventListener("mouseenter", () => onHover(place.id));
  btn.addEventListener("mouseleave", () => onHover(null));

  return btn;
}

export function setPinState(
  el: HTMLElement,
  opts: {
    tier: PinTier;
    hovered: boolean;
    stale: boolean;
    score: number | null;
    name: string;
  }
) {
  el.dataset.tier = opts.tier;
  el.dataset.state = opts.hovered ? "hovered" : "rest";
  el.dataset.stale = opts.stale ? "true" : "false";
  el.dataset.hasScore = opts.score != null ? "true" : "false";

  const scoreEl = el.querySelector<HTMLElement>(".er-pin-score");
  if (scoreEl) {
    scoreEl.textContent = opts.score != null ? String(opts.score) : "";
  }
  const sparkleEl = el.querySelector<HTMLElement>(".er-pin-sparkle");
  if (sparkleEl) {
    sparkleEl.style.display = opts.tier === "top" ? "inline" : "none";
  }
  el.setAttribute(
    "aria-label",
    `${opts.name}${opts.score != null ? `, ${opts.score}% match` : ""}`
  );
}

export function createOriginEl(
  pin: OriginPin,
  index: number,
  total: number,
  isDark: boolean,
  armed: boolean,
  excluded: boolean
): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "er-origin";
  el.dataset.originId = pin.id;
  el.dataset.armed = armed ? "true" : "false";
  el.style.zIndex = "30";

  const hex = originHex(index, isDark);
  const chip = originChipCss(index, isDark);
  const ringStyle = excluded
    ? `0 0 0 3px ${isDark ? "#fdd663" : "#f29900"}, 0 2px 6px rgba(0,0,0,0.38)`
    : "0 2px 6px rgba(0,0,0,0.38)";
  const trimmedName = pin.name?.trim() ?? "";
  const nameTag = trimmedName
    ? `<span style="position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:4px;white-space:nowrap;max-width:110px;overflow:hidden;text-overflow:ellipsis;padding:1px 7px;border-radius:9999px;font-size:11px;font-weight:600;line-height:16px;background:${isDark ? "rgba(32,33,36,0.92)" : "rgba(255,255,255,0.94)"};color:${isDark ? "#e8eaed" : "#202124"};border:1px solid ${hex};box-shadow:0 1px 4px rgba(0,0,0,0.28);pointer-events:none;">${escapeHtml(trimmedName)}</span>`
    : "";

  if (total === 1) {
    el.innerHTML = `
      <span class="er-origin-halo" style="background:${hex};"></span>
      <span style="width:18px;height:18px;border-radius:9999px;background:${hex};border:3px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
      ${nameTag}
    `;
  } else {
    el.innerHTML = `
      <span class="er-origin-halo" style="background:${hex};"></span>
      <span style="width:24px;height:24px;border-radius:9999px;background:${chip.backgroundColor};color:${chip.color};border:${chip.borderWidth === "0px" ? "2px solid #ffffff" : `2px solid ${chip.borderColor}`};box-shadow:${ringStyle};display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;">
        ${escapeHtml(pin.id)}
      </span>
      ${nameTag}
    `;
  }
  return el;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function boxesIntersect(a: Box, b: Box): boolean {
  return !(
    a.right < b.left ||
    a.left > b.right ||
    a.bottom < b.top ||
    a.top > b.bottom
  );
}

export function declutterLabels(container: HTMLElement | null) {
  if (!container) return;
  const pins = Array.from(container.querySelectorAll<HTMLElement>(".er-pin"));
  if (pins.length === 0) return;

  for (const p of pins) {
    p.dataset.labelVisible = "false";
    p.dataset.labelSide = "right";
  }

  const pinBoxes: Array<{ el: HTMLElement; rect: Box }> = [];
  for (const p of pins) {
    const r = p.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    pinBoxes.push({
      el: p,
      rect: {
        left: r.left - 3,
        right: r.right + 3,
        top: r.top - 3,
        bottom: r.bottom + 3,
      },
    });
  }

  const priority = (el: HTMLElement): number => {
    if (el.dataset.tier === "selected") return 0;
    if (el.dataset.state === "hovered") return 1;
    if (el.dataset.tier === "top") return 2;
    if (el.dataset.tier === "score") return 3;
    return 9;
  };

  const candidates = pins
    .filter((p) => priority(p) <= 3)
    .sort((a, b) => {
      const pa = priority(a);
      const pb = priority(b);
      if (pa !== pb) return pa - pb;
      const sa = Number(a.querySelector(".er-pin-score")?.textContent || 0);
      const sb = Number(b.querySelector(".er-pin-score")?.textContent || 0);
      return sb - sa;
    });

  const placedLabels: Box[] = [];
  let shownCount = 0;

  for (const pin of candidates) {
    const pRank = priority(pin);
    const mustShow = pRank <= 2;
    if (!mustShow && shownCount >= 5) continue;

    const labelEl = pin.querySelector<HTMLElement>(".er-pin-label");
    if (!labelEl) continue;

    const textLen = (labelEl.textContent || "").length;
    const estWidth = Math.min(140, Math.max(44, textLen * 6.8 + 8));
    const estHeight = 18;
    const pinRect = pin.getBoundingClientRect();
    if (pinRect.width === 0 && pinRect.height === 0) continue;

    const midY = (pinRect.top + pinRect.bottom) / 2;
    const rightBox: Box = {
      left: pinRect.right + 4,
      right: pinRect.right + 4 + estWidth,
      top: midY - estHeight / 2,
      bottom: midY + estHeight / 2,
    };
    const leftBox: Box = {
      left: pinRect.left - 4 - estWidth,
      right: pinRect.left - 4,
      top: midY - estHeight / 2,
      bottom: midY + estHeight / 2,
    };

    const collides = (candidateBox: Box) => {
      for (const lb of placedLabels) {
        if (boxesIntersect(candidateBox, lb)) return true;
      }
      for (const pb of pinBoxes) {
        if (pb.el === pin) continue;
        if (boxesIntersect(candidateBox, pb.rect)) return true;
      }
      return false;
    };

    if (!collides(rightBox) || mustShow) {
      pin.dataset.labelSide = "right";
      pin.dataset.labelVisible = "true";
      placedLabels.push(rightBox);
      shownCount += 1;
    } else if (!collides(leftBox)) {
      pin.dataset.labelSide = "left";
      pin.dataset.labelVisible = "true";
      placedLabels.push(leftBox);
      shownCount += 1;
    }
  }
}
