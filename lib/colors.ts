import type { AqiCategory, ThermalClass } from "./calibration";

export type MapMode = "pm25" | "heat" | "rsi";

type Stop = [number, string];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function interpolate(stops: Stop[], v: number): string {
  if (!Number.isFinite(v)) return "#9ca3af";
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [x0, c0] = stops[i - 1];
      const [x1, c1] = stops[i];
      const f = (v - x0) / (x1 - x0);
      const a = hexToRgb(c0);
      const b = hexToRgb(c1);
      const mix = a.map((x, k) => Math.round(x + f * (b[k] - x)));
      return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
    }
  }
  return stops[stops.length - 1][1];
}

const GREEN = "#16a34a";
const YELLOW = "#facc15";
const ORANGE = "#f97316";
const RED = "#dc2626";

/** Anchored on AQI breakpoints: GOOD ends at 12, MODERATE at 35.4, USG at 55.4. */
export const PM_STOPS: Stop[] = [
  [0, GREEN],
  [12, YELLOW],
  [35.4, ORANGE],
  [55.4, RED],
];

/** Anchored on NWS heat-index bands: caution 26.7, extreme caution 32.2, danger 39.4. */
export const HEAT_STOPS: Stop[] = [
  [26.7, GREEN],
  [29.5, YELLOW],
  [32.2, ORANGE],
  [39.4, RED],
];

/** Runner Safety Index, higher is better. */
export const RSI_STOPS: Stop[] = [
  [45, RED],
  [60, ORANGE],
  [75, YELLOW],
  [90, GREEN],
];

export const MODE_META: Record<MapMode, { label: string; unit: string; stops: Stop[] }> = {
  pm25: { label: "Air Quality (PM2.5)", unit: "µg/m³", stops: PM_STOPS },
  heat: { label: "Thermal Comfort (Heat Index)", unit: "°C", stops: HEAT_STOPS },
  rsi: { label: "Combined Runner Score", unit: "/100", stops: RSI_STOPS },
};

export function colorFor(mode: MapMode, v: number): string {
  return interpolate(MODE_META[mode].stops, v);
}

export const AQI_COLORS: Record<AqiCategory, { bg: string; fg: string; label: string }> = {
  GOOD: { bg: "#00e400", fg: "#052e16", label: "Good" },
  MODERATE: { bg: "#ffff00", fg: "#422006", label: "Moderate" },
  USG: { bg: "#ff7e00", fg: "#ffffff", label: "Unhealthy for sensitive groups" },
  UNHEALTHY: { bg: "#ff0000", fg: "#ffffff", label: "Unhealthy" },
  VERY_UNHEALTHY: { bg: "#8f3f97", fg: "#ffffff", label: "Very unhealthy" },
  HAZARDOUS: { bg: "#7e0023", fg: "#ffffff", label: "Hazardous" },
};

export const THERMAL_META: Record<ThermalClass, { bg: string; fg: string; label: string; advice: string }> = {
  SAFE: { bg: "#dcfce7", fg: "#14532d", label: "No heat warning", advice: "Heat index below the NWS caution band." },
  CAUTION: {
    bg: "#fef9c3",
    fg: "#713f12",
    label: "Caution",
    advice: "Fatigue possible with prolonged exposure and activity. Carry water.",
  },
  EXTREME_CAUTION: {
    bg: "#ffedd5",
    fg: "#7c2d12",
    label: "Extreme caution",
    advice: "Heat cramps and heat exhaustion possible. Shorten the run or slow the pace.",
  },
  DANGER: {
    bg: "#fee2e2",
    fg: "#7f1d1d",
    label: "Danger",
    advice: "Heat exhaustion likely, heat stroke possible. Avoid strenuous running.",
  },
  EXTREME_DANGER: {
    bg: "#fecaca",
    fg: "#450a0a",
    label: "Extreme danger",
    advice: "Heat stroke highly likely. Do not run outdoors.",
  },
};
