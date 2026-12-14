/**
 * PM2.5 recalibration, AQI classification, heat-stress classification and the
 * composite Runner Safety Index (RSI).
 */

export type AqiCategory = "GOOD" | "MODERATE" | "USG" | "UNHEALTHY" | "VERY_UNHEALTHY" | "HAZARDOUS";
export type ThermalClass = "SAFE" | "CAUTION" | "EXTREME_CAUTION" | "DANGER" | "EXTREME_DANGER";

export const AQI_CATEGORIES: AqiCategory[] = ["GOOD", "MODERATE", "USG", "UNHEALTHY", "VERY_UNHEALTHY", "HAZARDOUS"];
export const THERMAL_CLASSES: ThermalClass[] = ["SAFE", "CAUTION", "EXTREME_CAUTION", "DANGER", "EXTREME_DANGER"];

/**
 * US EPA correction for Plantower-based low-cost sensors (Barkjohn et al. 2021):
 *   PM2.5 = 0.524 * raw - 0.0862 * RH + 5.75, floored at 0.
 */
export function calibratePm25(rawPm25: number, rhPct: number): number {
  return Math.max(0, 0.524 * rawPm25 - 0.0862 * rhPct + 5.75);
}

/**
 * Pre-2024 US EPA PM2.5 breakpoints (as specified). The two upper bands are
 * included so values above 150.4 still classify instead of falling through.
 */
const AQI_BREAKPOINTS: { max: number; category: AqiCategory }[] = [
  { max: 12.0, category: "GOOD" },
  { max: 35.4, category: "MODERATE" },
  { max: 55.4, category: "USG" },
  { max: 150.4, category: "UNHEALTHY" },
  { max: 250.4, category: "VERY_UNHEALTHY" },
  { max: Number.POSITIVE_INFINITY, category: "HAZARDOUS" },
];

/** EPA truncates concentrations to 0.1 µg/m³ before the breakpoint lookup. */
export function classifyAqi(pm25: number): AqiCategory {
  const truncated = Math.floor(pm25 * 10 + 1e-9) / 10;
  return AQI_BREAKPOINTS.find((b) => truncated <= b.max)!.category;
}

/** NWS heat index bands: 80 / 90 / 103 / 124 °F converted to °C. */
const HEAT_BANDS: { min: number; cls: ThermalClass }[] = [
  { min: 51.1, cls: "EXTREME_DANGER" },
  { min: 39.4, cls: "DANGER" },
  { min: 32.2, cls: "EXTREME_CAUTION" },
  { min: 26.7, cls: "CAUTION" },
];

export function classifyHeatIndex(heatIndexC: number): ThermalClass {
  return HEAT_BANDS.find((b) => heatIndexC >= b.min)?.cls ?? "SAFE";
}

function piecewise(x: number, stops: [number, number][]): number {
  if (x <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [x1, y1] = stops[i];
    if (x <= x1) {
      const [x0, y0] = stops[i - 1];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return stops[stops.length - 1][1];
}

/** PM2.5 sub-score: 100 = clean air. Anchored on the AQI breakpoints. */
export const PM_SCORE_STOPS: [number, number][] = [
  [0, 100],
  [12.0, 80],
  [35.4, 50],
  [55.4, 25],
  [150.4, 0],
];

/** Heat sub-score: 100 below the NWS caution threshold. Anchored on the NWS bands. */
export const HEAT_SCORE_STOPS: [number, number][] = [
  [26.7, 100],
  [32.2, 70],
  [39.4, 35],
  [51.1, 0],
];

export function pmSubScore(pm25: number): number {
  return piecewise(pm25, PM_SCORE_STOPS);
}

export function heatSubScore(heatIndexC: number): number {
  return piecewise(heatIndexC, HEAT_SCORE_STOPS);
}

/** Runner Safety Index, 0-100 (higher = safer). Default weights: 60% PM2.5, 40% heat. */
export function runnerSafetyIndex(pm25: number, heatIndexC: number, pmWeight = 0.6): number {
  return pmWeight * pmSubScore(pm25) + (1 - pmWeight) * heatSubScore(heatIndexC);
}
