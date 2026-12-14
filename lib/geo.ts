/** Small geodesy helpers and a metric hexagonal grid. */

export type LatLng = [number, number];

const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;

export function haversineM(a: LatLng, b: LatLng): number {
  const p1 = a[0] * RAD;
  const p2 = b[0] * RAD;
  const dp = p2 - p1;
  const dl = (b[1] - a[1]) * RAD;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing in degrees, 0 = north. */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const p1 = a[0] * RAD;
  const p2 = b[0] * RAD;
  const dl = (b[1] - a[1]) * RAD;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) / RAD) + 360) % 360;
}

export function compass(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(deg / 45) % 8];
}

/**
 * Equirectangular projection around a fixed origin. Error is well under 0.1%
 * over the few kilometres covered by a survey.
 */
export interface GridOrigin {
  lat: number;
  lng: number;
}

export function project(origin: GridOrigin, p: LatLng): [number, number] {
  const x = (p[1] - origin.lng) * RAD * EARTH_RADIUS_M * Math.cos(origin.lat * RAD);
  const y = (p[0] - origin.lat) * RAD * EARTH_RADIUS_M;
  return [x, y];
}

export function unproject(origin: GridOrigin, xy: [number, number]): LatLng {
  const lat = origin.lat + xy[1] / (RAD * EARTH_RADIUS_M);
  const lng = origin.lng + xy[0] / (RAD * EARTH_RADIUS_M * Math.cos(origin.lat * RAD));
  return [lat, lng];
}

/**
 * Pointy-top hexagons in axial (q, r) coordinates. `sizeM` is the width across
 * flats, which equals the centre-to-centre spacing of neighbouring cells.
 */
export class HexGrid {
  readonly circumradius: number;

  constructor(
    readonly origin: GridOrigin,
    readonly sizeM: number,
  ) {
    this.circumradius = sizeM / Math.sqrt(3);
  }

  cellOf(p: LatLng): { q: number; r: number; id: string } {
    const [x, y] = project(this.origin, p);
    const R = this.circumradius;
    const qf = ((Math.sqrt(3) / 3) * x - (1 / 3) * y) / R;
    const rf = ((2 / 3) * y) / R;
    const [q, r] = cubeRound(qf, rf);
    return { q, r, id: `${q}:${r}` };
  }

  center(q: number, r: number): LatLng {
    const R = this.circumradius;
    return unproject(this.origin, [R * Math.sqrt(3) * (q + r / 2), R * 1.5 * r]);
  }

  polygon(q: number, r: number): LatLng[] {
    const R = this.circumradius;
    const cx = R * Math.sqrt(3) * (q + r / 2);
    const cy = R * 1.5 * r;
    const corners: LatLng[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (60 * i - 30) * RAD;
      corners.push(unproject(this.origin, [cx + R * Math.cos(a), cy + R * Math.sin(a)]));
    }
    return corners;
  }
}

function cubeRound(qf: number, rf: number): [number, number] {
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  // Normalise -0 so ids are stable.
  return [q + 0, r + 0];
}
