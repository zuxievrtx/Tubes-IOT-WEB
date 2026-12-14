/**
 * Turns recommender output into plain-language Bahasa Indonesia route cards:
 * route names from nearby streets, safety score, comparisons, traffic estimate,
 * hydration and timing tips.
 */
import { classifyAqi, heatSubScore, pmSubScore, type AqiCategory, type ThermalClass } from "./calibration";
import { localMinuteOfDay } from "./dataProcessor";
import { fmtMinuteOfDay } from "./format";
import { bearingDeg, haversineM, type LatLng } from "./geo";
import type { Recommendation, RouteCandidate } from "./recommender";
import type { ProcessedPoint } from "./types";

export type Tone = "fresh" | "caution" | "warning";

/**
 * Street anchors along the surveyed area, reverse-geocoded from OpenStreetMap
 * (Nominatim, Dec 2026). `arterial` marks busy public roads.
 * shortcut: static table for the data_1.json survey area; regenerate from OSM when surveys cover new streets.
 */
const STREETS: { at: LatLng; name: string; arterial?: boolean }[] = [
  { at: [-7.044282, 110.441783], name: "Jl. Dengkek Sari" },
  { at: [-7.043547, 110.440623], name: "Jl. Dengkek Sari" },
  { at: [-7.048018, 110.43608], name: "Jl. Banyu Putih Raya", arterial: true },
  { at: [-7.048364, 110.434654], name: "Jl. Banyu Putih Raya", arterial: true },
  { at: [-7.051718, 110.433017], name: "Jl. Banyu Putih Raya", arterial: true },
  { at: [-7.054277, 110.433347], name: "Jl. Prof. Soedarto", arterial: true },
  { at: [-7.055463, 110.436746], name: "Jl. Prof. Soedarto", arterial: true },
  { at: [-7.056143, 110.440075], name: "Jl. Prof. Soedarto", arterial: true },
  { at: [-7.054915, 110.4429], name: "Jl. Prof. Soedarto", arterial: true },
  { at: [-7.054274, 110.444387], name: "Jl. Prof. Soedarto", arterial: true },
  { at: [-7.052472, 110.443017], name: "Jl. Lingkar Utara Undip" },
  { at: [-7.053227, 110.443042], name: "Jl. Lingkar Utara Undip" },
  { at: [-7.048, 110.44], name: "Jl. Lingkar Utara Undip" },
  { at: [-7.046158, 110.442693], name: "Jl. Prof. Moeljono" },
  { at: [-7.048057, 110.445392], name: "Jl. Prof. Moeljono" },
  { at: [-7.050601, 110.444368], name: "Jl. Prof. Moeljono" },
  { at: [-7.056486, 110.444593], name: "Jl. Gerungsari" },
  { at: [-7.057589, 110.445458], name: "Jl. Timoho Timur" },
  { at: [-7.059493, 110.445499], name: "Jl. Bulusan Utara" },
  { at: [-7.059497, 110.443919], name: "Jl. Timoho Timur" },
  { at: [-7.044353, 110.440313], name: "Jalan Kampus UNDIP" },
  { at: [-7.046441, 110.440982], name: "Jalan Kampus UNDIP" },
  { at: [-7.047122, 110.438785], name: "Jalan Kampus UNDIP" },
  { at: [-7.05, 110.438], name: "Jalan Kampus UNDIP" },
  { at: [-7.049989, 110.444746], name: "Jalan Kampus UNDIP" },
  { at: [-7.047673, 110.444978], name: "Jalan Kampus UNDIP" },
  { at: [-7.046128, 110.442333], name: "Jalan Kampus UNDIP" },
];

export function nearestStreet(p: LatLng, maxM = 200) {
  let best: (typeof STREETS)[number] | null = null;
  let bestD = maxM;
  for (const s of STREETS) {
    const d = haversineM(p, s.at);
    if (d < bestD) [best, bestD] = [s, d];
  }
  return best;
}

const SECTOR: Record<string, string> = {
  N: "Utara",
  NE: "Timur Laut",
  E: "Timur",
  SE: "Tenggara",
  S: "Selatan",
  SW: "Barat Daya",
  W: "Barat",
  NW: "Barat Laut",
};
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export const AQI_ID: Record<AqiCategory, { label: string; tone: Tone }> = {
  GOOD: { label: "Baik", tone: "fresh" },
  MODERATE: { label: "Sedang", tone: "caution" },
  USG: { label: "Kurang Sehat", tone: "warning" },
  UNHEALTHY: { label: "Tidak Sehat", tone: "warning" },
  VERY_UNHEALTHY: { label: "Sangat Tidak Sehat", tone: "warning" },
  HAZARDOUS: { label: "Berbahaya", tone: "warning" },
};

export const THERMAL_ID: Record<ThermalClass, { label: string; tone: Tone }> = {
  SAFE: { label: "Nyaman", tone: "fresh" },
  CAUTION: { label: "Hangat - Waspada", tone: "caution" },
  EXTREME_CAUTION: { label: "Panas - Waspada Tinggi", tone: "warning" },
  DANGER: { label: "Panas Berbahaya", tone: "warning" },
  EXTREME_DANGER: { label: "Sangat Berbahaya", tone: "warning" },
};

/** Fluid guidance by heat stress, ml per hour of running (ACSM range 400-800 ml/h, more in heat). */
const FLUID_ML_PER_H: Record<ThermalClass, number> = {
  SAFE: 400,
  CAUTION: 600,
  EXTREME_CAUTION: 800,
  DANGER: 1000,
  EXTREME_DANGER: 1000,
};

export interface Bar {
  pct: number;
  label: string;
  tone: Tone;
  note: string;
}

export interface RouteCard {
  id: string;
  letter: string;
  name: string;
  area: string;
  score: number;
  tag: { label: string; tone: Tone };
  avoid: boolean;
  km: number;
  minutes: number;
  air: Bar;
  heat: Bar;
  traffic: Bar;
  /** % lower mean PM2.5 than the most-exposed route of similar length. */
  cleanerPct: number;
  /** Heat index difference vs the most-exposed route, °C (negative = cooler). */
  heatDeltaC: number;
  summary: string;
  description: string;
  advice: string;
  hydrationMl: number;
  bestTime: string | null;
  candidate: RouteCandidate;
}

const tone = (score: number): Tone => (score >= 75 ? "fresh" : score >= 60 ? "caution" : "warning");
const round = (v: number, step: number) => Math.round(v / step) * step;

function streetShares(c: RouteCandidate) {
  const len = new Map<string, number>();
  let arterial = 0;
  let total = 0;
  for (let i = 1; i < c.path.length; i++) {
    const seg = haversineM(c.path[i - 1], c.path[i]);
    const s = nearestStreet(c.path[i]);
    total += seg;
    if (!s) continue;
    len.set(s.name, (len.get(s.name) ?? 0) + seg);
    if (s.arterial) arterial += seg;
  }
  const ranked = [...len.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  return { ranked, arterialShare: total ? arterial / total : 0 };
}

function sectorOf(c: RouteCandidate, centroid: LatLng) {
  const mid: LatLng = [
    c.path.reduce((s, p) => s + p[0], 0) / c.path.length,
    c.path.reduce((s, p) => s + p[1], 0) / c.path.length,
  ];
  return haversineM(centroid, mid) < 80 ? "Tengah" : SECTOR[COMPASS[Math.round(bearingDeg(centroid, mid) / 45) % 8]];
}

function bestTimeFor(c: RouteCandidate, points: ProcessedPoint[]): string | null {
  const cells = new Set(c.cells);
  const mins = points.filter((p) => p.cellId && cells.has(p.cellId)).map((p) => localMinuteOfDay(p.t));
  if (mins.length === 0) return null;
  const from = Math.floor(Math.min(...mins) / 30) * 30;
  const to = Math.max(from + 30, Math.ceil(Math.max(...mins) / 30) * 30);
  return `${fmtMinuteOfDay(from)} – ${fmtMinuteOfDay(to)} WIB`;
}

/**
 * Route A and B are the two best recommendations; C is the most-exposed route of
 * similar length so runners see what they avoid. Falls back to the third pick when
 * the most-exposed route is already shown.
 */
export function buildRouteCards(rec: Recommendation, points: ProcessedPoint[], paceMinPerKm: number): RouteCard[] {
  if (rec.routes.length === 0) return [];
  const base = rec.baseline ?? rec.routes[rec.routes.length - 1];
  const picks = rec.routes.includes(base) ? rec.routes.slice(0, 3) : [...rec.routes.slice(0, 2), base];
  const all = rec.graph.cells;
  const ids = Object.keys(all);
  const centroid: LatLng = [
    ids.reduce((s, id) => s + all[id].center[0], 0) / ids.length,
    ids.reduce((s, id) => s + all[id].center[1], 0) / ids.length,
  ];

  const cards = picks.map((c, i): RouteCard => {
    const m = c.metrics;
    const score = Math.round(m.score);
    const { ranked, arterialShare } = streetShares(c);
    const main = ranked[0] ?? "Jalan Kampus UNDIP";
    const avoid = score < 65 || m.hotspotCells > 0 || (c === base && picks.length > 1 && arterialShare > 0.3);
    const sector = sectorOf(c, centroid);
    const cleanerPct = c === base ? 0 : Math.max(0, Math.round((1 - m.meanPm25 / base.metrics.meanPm25) * 100));
    const heatDeltaC = c === base ? 0 : m.meanHeatIndex - base.metrics.meanHeatIndex;
    const aqi = classifyAqi(m.meanPm25);
    const quiet = Math.round((1 - arterialShare) * 100);
    const km = m.totalM / 1000;
    const minutes = Math.round(km * paceMinPerKm);
    const feels = Math.round(m.meanHeatIndex);

    const advice = [
      avoid
        ? `Melewati ${ranked.find((n) => STREETS.some((s) => s.name === n && s.arterial)) ?? "jalan raya"} dengan lonjakan asap kendaraan. Pilih rute lain bila bisa.`
        : cleanerPct >= 5
          ? `Lebih bersih ${cleanerPct}% dibanding jalur pinggir jalan raya.`
          : "Kualitas udara setara rute lain di jarak ini.",
      m.thermal !== "SAFE" ? `Bawa air minum karena suhu terasa cukup hangat (${feels}°C).` : "",
    ]
      .filter(Boolean)
      .join(" ");

    return {
      id: c.id,
      letter: "ABC"[i],
      name: `Rute ${main === "Jalan Kampus UNDIP" ? "Kampus UNDIP" : main.replace(/^Jl\. /, "")}`,
      area: `Jalur ${sector}${ranked[1] ? ` • ${ranked[1]}` : ""}`,
      score,
      tag: { label: "", tone: tone(score) },
      avoid,
      km,
      minutes,
      air: {
        pct: Math.round(pmSubScore(m.meanPm25)),
        label: AQI_ID[aqi].label,
        tone: AQI_ID[aqi].tone,
        note:
          cleanerPct >= 5
            ? `${cleanerPct}% lebih bersih dibanding rute di tepi jalan raya.`
            : m.hotspotCells > 0
              ? "Melewati titik lonjakan polusi kendaraan."
              : "Setara dengan rute lain di jarak ini.",
      },
      heat: {
        pct: Math.round(heatSubScore(m.meanHeatIndex)),
        label: THERMAL_ID[m.thermal].label,
        tone: THERMAL_ID[m.thermal].tone,
        note:
          `Terasa sekitar ${feels}°C` +
          (Math.round(m.maxHeatIndex) > feels ? `, hingga ${Math.round(m.maxHeatIndex)}°C di beberapa titik.` : ".") +
          (m.thermal === "SAFE" ? "" : " Kurangi intensitas bila terasa gerah."),
      },
      traffic: {
        pct: quiet,
        label: quiet >= 80 ? "Sepi" : quiet >= 50 ? "Sedang" : "Padat",
        tone: quiet >= 80 ? "fresh" : quiet >= 50 ? "caution" : "warning",
        note:
          quiet >= 80
            ? "Dominan jalan kampus dan jalan lingkungan minim kendaraan."
            : `${100 - quiet}% jalur menyusuri jalan raya (${ranked.filter((n) => STREETS.some((s) => s.name === n && s.arterial)).join(", ")}).`,
      },
      cleanerPct,
      heatDeltaC,
      summary: [
        `${km.toFixed(1)} km`,
        `${minutes} mnt`,
        avoid
          ? "Polusi Kendaraan Tinggi"
          : cleanerPct >= 5
            ? `Udara ${AQI_ID[aqi].label} (${cleanerPct}% lebih bersih)`
            : `Udara ${AQI_ID[aqi].label}`,
      ].join(" • "),
      description: avoid
        ? `Terlalu dekat dengan lalu lintas ${main}; paparan asap kendaraan tinggi.`
        : `Sebagian besar lewat ${main}${ranked[1] ? ` dan ${ranked[1]}` : ""}${m.hotspotCells === 0 ? ", jauh dari titik polusi kendaraan" : ""}.`,
      advice,
      hydrationMl: Math.max(250, round((minutes / 60) * FLUID_ML_PER_H[m.thermal], 50)),
      bestTime: bestTimeFor(c, points),
      candidate: c,
    };
  });

  // Unique names: add the sector when two routes share the main street.
  const dupes = new Set(cards.map((c) => c.name).filter((n, i, a) => a.indexOf(n) !== i));
  for (const c of cards) if (dupes.has(c.name)) c.name += ` ${c.area.split(" • ")[0].replace("Jalur ", "")}`;

  // Tags: cleanest and coolest among the recommended routes, warning for the avoid route.
  const ok = cards.filter((c) => !c.avoid);
  const cleanest = ok.reduce<RouteCard | null>((b, c) => (!b || c.candidate.metrics.meanPm25 < b.candidate.metrics.meanPm25 ? c : b), null);
  const coolest = ok
    .filter((c) => c !== cleanest)
    .reduce<RouteCard | null>((b, c) => (!b || c.candidate.metrics.meanHeatIndex < b.candidate.metrics.meanHeatIndex ? c : b), null);
  for (const c of cards) {
    c.tag =
      c.avoid
        ? { label: "Tidak Disarankan", tone: "warning" }
        : c === cleanest
          ? { label: "Paling Bersih", tone: "fresh" }
          : c === coolest && c.heatDeltaC < 0
            ? { label: "Lebih Sejuk", tone: "fresh" }
            : { label: "Alternatif", tone: tone(c.score) };
  }
  return cards;
}

/** Area-wide condition for the header pill, e.g. "Tembalang • Sedang, 28°C". */
export function areaStatus(points: ProcessedPoint[]) {
  const pm = points.reduce((s, p) => s + p.pm25Cal, 0) / points.length;
  const temps = points.map((p) => p.tempC).filter((t): t is number => t !== null);
  const temp = temps.length ? temps.reduce((s, t) => s + t, 0) / temps.length : null;
  const aqi = AQI_ID[classifyAqi(pm)];
  return { label: `Tembalang • ${aqi.label}${temp !== null ? `, ${Math.round(temp)}°C` : ""}`, tone: aqi.tone, pm };
}

/** Air zone for the live run badge, from the nearest surveyed reading. */
export function airZone(p: LatLng, points: ProcessedPoint[]) {
  let near: ProcessedPoint | null = null;
  let best = 150;
  for (const q of points) {
    const d = haversineM(p, [q.lat, q.lng]);
    if (d < best) [near, best] = [q, d];
  }
  if (!near) return { label: "Di luar area terukur", tone: "caution" as Tone, point: null };
  const cat = classifyAqi(near.pm25Cal);
  const label =
    cat === "GOOD" ? "Kamu berada di Zona Udara Segar" : cat === "MODERATE" ? "Zona Udara Sedang" : "Zona Polusi Tinggi, percepat lewat";
  return { label, tone: AQI_ID[cat].tone, point: near };
}
