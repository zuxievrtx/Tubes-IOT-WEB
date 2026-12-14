import { PIPELINE_CONFIG } from "./config";

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: PIPELINE_CONFIG.timezone,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: PIPELINE_CONFIG.timezone,
  day: "numeric",
  month: "short",
  year: "numeric",
});

export const fmtTime = (t: number) => timeFmt.format(t);
export const fmtDate = (t: number) => dateFmt.format(t);

export function fmtMinuteOfDay(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
}

export function fmtKm(m: number, digits = 2): string {
  return `${(m / 1000).toFixed(digits)} km`;
}

export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export function fmtPace(minPerKm: number): string {
  const m = Math.floor(minPerKm);
  const s = Math.round((minPerKm - m) * 60);
  return `${m}:${String(s).padStart(2, "0")} /km`;
}
