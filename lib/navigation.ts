/** Path math for live navigation: distance along a route, interpolation and turn cues. */
import { bearingDeg, haversineM, type LatLng } from "./geo";

export function cumulative(path: LatLng[]): number[] {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + haversineM(path[i - 1], path[i]));
  return cum;
}

/** Position `d` metres along the path, clamped to its ends. */
export function pointAt(path: LatLng[], cum: number[], d: number): LatLng {
  if (d <= 0) return path[0];
  const total = cum[cum.length - 1];
  if (d >= total) return path[path.length - 1];
  let i = 1;
  while (cum[i] < d) i++;
  const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  const [a, b] = [path[i - 1], path[i]];
  return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
}

export type TurnDir = "kiri" | "kanan" | "putar balik";
export interface TurnCue {
  atM: number;
  dir: TurnDir;
  at: LatLng;
}

/**
 * Turns where the heading `lookM` before and after a vertex differs by more than
 * `minDeg`. The look-ahead window smooths the 60° zig-zag of hex-cell centres.
 */
export function turnCues(path: LatLng[], cum = cumulative(path), lookM = 40, minDeg = 50): TurnCue[] {
  const total = cum[cum.length - 1];
  const out: (TurnCue & { mag: number })[] = [];
  for (let i = 1; i < path.length - 1; i++) {
    const d = cum[i];
    const before = pointAt(path, cum, Math.max(0, d - lookM));
    const after = pointAt(path, cum, Math.min(total, d + lookM));
    if (haversineM(before, path[i]) < 5 || haversineM(path[i], after) < 5) continue;
    const delta = ((bearingDeg(path[i], after) - bearingDeg(before, path[i]) + 540) % 360) - 180;
    const mag = Math.abs(delta);
    if (mag < minDeg) continue;
    const cue = { atM: d, at: path[i], dir: (mag > 150 ? "putar balik" : delta > 0 ? "kanan" : "kiri") as TurnDir, mag };
    const last = out[out.length - 1];
    // Neighbouring vertices of one bend: keep the sharpest.
    if (last && d - last.atM < lookM * 1.5) {
      if (mag > last.mag) out[out.length - 1] = cue;
    } else out.push(cue);
  }
  return out.map(({ mag: _, ...c }) => c);
}

/** Repeat a closed lap `laps` times so navigation covers the full target distance. */
export function repeatLaps(path: LatLng[], laps: number): LatLng[] {
  const out = [...path];
  for (let i = 1; i < laps; i++) out.push(...path.slice(1));
  return out;
}
