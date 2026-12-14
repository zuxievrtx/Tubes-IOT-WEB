/**
 * Route recommender over the Route Health Graph.
 *
 * Candidate generation: starting cells are spread over the graph with
 * farthest-point sampling. For each start S and several turnaround cells T at
 * roughly half the lap distance, the outbound leg is the lowest-exposure path
 * S→T and the return leg is the lowest-exposure path T→S with the outbound
 * corridor penalised. Where the network offers a different way back this gives a
 * loop; where it does not, the result is an out-and-back. Short laps are repeated
 * to approach the target distance.
 */

import { classifyAqi, classifyHeatIndex, heatSubScore, type AqiCategory, type ThermalClass } from "./calibration";
import { PIPELINE_CONFIG } from "./config";
import { buildRouteGraph, filterByTimeOfDay, type TimeFilterResult } from "./dataProcessor";
import { bearingDeg, compass, haversineM, type LatLng } from "./geo";
import type { GraphCell, ProcessedDataset, RouteGraph } from "./types";

export type RunnerProfile = "general" | "sensitive";

interface ProfileSpec {
  label: string;
  /** PM2.5 → sub-score stops. */
  pmStops: [number, number][];
  pmWeight: number;
  /** How strongly routing avoids low-score cells (0 = shortest path). */
  aversion: number;
  /** Extra cost multiplier on hotspot cells. */
  hotspotCost: number;
  /** Ranking penalty per hotspot cell on the route. */
  hotspotRankPenalty: number;
}

export const PROFILES: Record<RunnerProfile, ProfileSpec> = {
  general: {
    label: "General",
    pmStops: [
      [0, 100],
      [12.0, 80],
      [35.4, 50],
      [55.4, 25],
      [150.4, 0],
    ],
    pmWeight: 0.6,
    aversion: 2,
    hotspotCost: 1,
    hotspotRankPenalty: 1,
  },
  // Sensitive runners (asthma, cardiopulmonary conditions): every AQI band is
  // scored like the band above it for the general population.
  sensitive: {
    label: "Sensitive / asthma",
    pmStops: [
      [0, 100],
      [12.0, 60],
      [35.4, 25],
      [55.4, 0],
    ],
    pmWeight: 0.6,
    aversion: 4,
    hotspotCost: 2.5,
    hotspotRankPenalty: 3,
  },
};

/**
 * Minute ventilation for high-intensity activity, adults 21-<31 y, from the
 * US EPA Exposure Factors Handbook (2011), Table 6-2: ~0.050 m³/min.
 */
export const RUNNING_VENTILATION_M3_PER_MIN = 0.05;

export interface RecommendOptions {
  targetKm: number;
  profile: RunnerProfile;
  /** Preferred start time as minutes after local midnight. */
  preferredMin: number;
  /** Running pace, minutes per km. */
  paceMinPerKm: number;
  timeWindowMin?: number;
}

export interface RouteMetrics {
  lapM: number;
  laps: number;
  totalM: number;
  meanPm25: number;
  maxPm25: number;
  meanHeatIndex: number;
  maxHeatIndex: number;
  score: number;
  aqi: AqiCategory;
  thermal: ThermalClass;
  hotspotCells: number;
  /** Fraction of distance per AQI category. */
  aqiShare: Partial<Record<AqiCategory, number>>;
  durationMin: number;
  inhaledUg: number;
}

export interface RouteCandidate {
  id: string;
  kind: "loop" | "out-and-back" | "mixed";
  cells: string[];
  path: LatLng[];
  metrics: RouteMetrics;
  rank: number;
  description: string;
}

export interface Recommendation {
  routes: RouteCandidate[];
  baseline: RouteCandidate | null;
  comparisons: string[];
  timeFilter: TimeFilterResult;
  graph: RouteGraph;
  candidatesEvaluated: number;
  /** Every generated candidate, best first. */
  candidates: RouteCandidate[];
  notes: string[];
}

/* ------------------------------------------------------------------ */

function piecewise(x: number, stops: [number, number][]): number {
  if (x <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const [x0, y0] = stops[i - 1];
      const [x1, y1] = stops[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return stops[stops.length - 1][1];
}

export function profileScore(cell: Pick<GraphCell, "pm25Cal" | "heatIndexC">, profile: RunnerProfile): number {
  const p = PROFILES[profile];
  return p.pmWeight * piecewise(cell.pm25Cal, p.pmStops) + (1 - p.pmWeight) * heatSubScore(cell.heatIndexC);
}

class MinHeap {
  private items: [number, string][] = [];
  get size() {
    return this.items.length;
  }
  push(item: [number, string]) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (a[parent][0] <= a[i][0]) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }
  pop(): [number, string] | undefined {
    const a = this.items;
    if (a.length === 0) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

function dijkstra(
  graph: RouteGraph,
  source: string,
  edgeCost: (edgeIdx: number) => number,
): { dist: Map<string, number>; prev: Map<string, string> } {
  const dist = new Map<string, number>([[source, 0]]);
  const prev = new Map<string, string>();
  const heap = new MinHeap();
  heap.push([0, source]);
  while (heap.size > 0) {
    const [d, u] = heap.pop()!;
    if (d > (dist.get(u) ?? Infinity)) continue;
    for (const { to, edge } of graph.adjacency[u]) {
      const nd = d + edgeCost(edge);
      if (nd < (dist.get(to) ?? Infinity)) {
        dist.set(to, nd);
        prev.set(to, u);
        heap.push([nd, to]);
      }
    }
  }
  return { dist, prev };
}

function walkBack(prev: Map<string, string>, source: string, target: string): string[] | null {
  const path = [target];
  let cur = target;
  while (cur !== source) {
    const p = prev.get(cur);
    if (!p) return null;
    path.push(p);
    cur = p;
  }
  return path.reverse();
}

function largestComponent(graph: RouteGraph): Set<string> {
  const seen = new Set<string>();
  let best = new Set<string>();
  for (const id of Object.keys(graph.cells)) {
    if (seen.has(id)) continue;
    const comp = new Set<string>([id]);
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const u = stack.pop()!;
      for (const { to } of graph.adjacency[u]) {
        if (!seen.has(to)) {
          seen.add(to);
          comp.add(to);
          stack.push(to);
        }
      }
    }
    if (comp.size > best.size) best = comp;
  }
  return best;
}

function spreadSample(ids: string[], cells: RouteGraph["cells"], first: string, minSpacingM: number, max: number) {
  const chosen = [first];
  const minD = new Map(ids.map((id) => [id, haversineM(cells[id].center, cells[first].center)]));
  while (chosen.length < max) {
    let bestId = "";
    let bestD = -1;
    for (const [id, d] of minD) if (d > bestD) [bestId, bestD] = [id, d];
    if (bestD < minSpacingM) break;
    chosen.push(bestId);
    for (const id of ids) {
      const d = haversineM(cells[id].center, cells[bestId].center);
      if (d < minD.get(id)!) minD.set(id, d);
    }
  }
  return chosen;
}

const NEIGHBOURS: [number, number][] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

function withNeighbours(ids: Iterable<string>, cells: RouteGraph["cells"]): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    out.add(id);
    const c = cells[id];
    for (const [dq, dr] of NEIGHBOURS) out.add(`${c.q + dq}:${c.r + dr}`);
  }
  return out;
}

function evaluate(
  graph: RouteGraph,
  cells: string[],
  opts: RecommendOptions,
): RouteMetrics {
  let lapM = 0;
  let pmSum = 0;
  let hiSum = 0;
  let scoreSum = 0;
  let maxPm = 0;
  let maxHi = -Infinity;
  const share: Partial<Record<AqiCategory, number>> = {};
  for (let i = 1; i < cells.length; i++) {
    const a = graph.cells[cells[i - 1]];
    const b = graph.cells[cells[i]];
    const len = haversineM(a.center, b.center);
    const pm = (a.pm25Cal + b.pm25Cal) / 2;
    const hi = (a.heatIndexC + b.heatIndexC) / 2;
    lapM += len;
    pmSum += pm * len;
    hiSum += hi * len;
    scoreSum += ((profileScore(a, opts.profile) + profileScore(b, opts.profile)) / 2) * len;
    const cat = classifyAqi(pm);
    share[cat] = (share[cat] ?? 0) + len;
  }
  for (const id of cells) {
    maxPm = Math.max(maxPm, graph.cells[id].pm25Cal);
    maxHi = Math.max(maxHi, graph.cells[id].heatIndexC);
  }
  for (const k of Object.keys(share) as AqiCategory[]) share[k]! /= lapM || 1;
  const laps = Math.max(1, Math.round((opts.targetKm * 1000) / Math.max(lapM, 1)));
  const totalM = lapM * laps;
  const meanPm25 = pmSum / (lapM || 1);
  const durationMin = (totalM / 1000) * opts.paceMinPerKm;
  return {
    lapM,
    laps,
    totalM,
    meanPm25,
    maxPm25: maxPm,
    meanHeatIndex: hiSum / (lapM || 1),
    maxHeatIndex: maxHi,
    score: scoreSum / (lapM || 1),
    aqi: classifyAqi(meanPm25),
    thermal: classifyHeatIndex(maxHi),
    hotspotCells: new Set(cells.filter((id) => graph.cells[id].hotspot)).size,
    aqiShare: share,
    durationMin,
    inhaledUg: meanPm25 * RUNNING_VENTILATION_M3_PER_MIN * durationMin,
  };
}

/** Cut a path at the first cell where the cumulative length reaches `lengthM`. */
function trimToLength(graph: RouteGraph, path: string[], lengthM: number): string[] {
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    acc += haversineM(graph.cells[path[i - 1]].center, graph.cells[path[i]].center);
    if (acc >= lengthM) return path.slice(0, i + 1);
  }
  return path;
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
}

/* ------------------------------------------------------------------ */

export function recommendRoutes(dataset: ProcessedDataset, opts: RecommendOptions): Recommendation {
  const notes: string[] = [];
  const timeFilter = filterByTimeOfDay(dataset.points, opts.preferredMin, opts.timeWindowMin ?? 90);
  if (!timeFilter.matched) {
    notes.push(
      "No measurements near the preferred time. Scores use every observation, which may not reflect conditions at that hour.",
    );
  }
  const graph = buildRouteGraph(timeFilter.points, dataset.gridOrigin, dataset.cellSizeM, PIPELINE_CONFIG);
  const empty: Recommendation = { routes: [], baseline: null, comparisons: [], timeFilter, graph, candidatesEvaluated: 0, candidates: [], notes };
  const component = largestComponent(graph);
  if (component.size < 3) {
    notes.push("Not enough connected route data to build recommendations.");
    return empty;
  }
  const ids = [...component];
  const profile = PROFILES[opts.profile];

  const cellScore = new Map(ids.map((id) => [id, profileScore(graph.cells[id], opts.profile)]));
  const baseCost = graph.edges.map((e) => {
    if (!component.has(e.a)) return Infinity;
    const s = ((cellScore.get(e.a) ?? 0) + (cellScore.get(e.b) ?? 0)) / 2;
    const hot = graph.cells[e.a].hotspot || graph.cells[e.b].hotspot ? profile.hotspotCost : 1;
    return e.lengthM * (1 + profile.aversion * (1 - s / 100)) * hot;
  });

  // Start cells: begin at the first recorded fix in the component, then spread out.
  const firstPt = timeFilter.points.find((p) => p.cellId && component.has(p.cellId));
  const starts = spreadSample(ids, graph.cells, firstPt?.cellId ?? ids[0], 200, 24);

  const targetM = opts.targetKm * 1000;
  const candidates: RouteCandidate[] = [];
  const seenKeys = new Set<string>();
  const push = (id: string, kind: RouteCandidate["kind"], route: string[]) => {
    const key = `${kind}|${[...new Set(route)].sort().join(",")}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    candidates.push({
      id,
      kind,
      cells: route,
      path: route.map((c) => graph.cells[c].center),
      metrics: evaluate(graph, route, opts),
      rank: 0,
      description: "",
    });
  };

  for (const s of starts) {
    const byLength = dijkstra(graph, s, (i) => (Number.isFinite(baseCost[i]) ? graph.edges[i].lengthM : Infinity));
    const reach = [...byLength.dist.entries()].filter(([id]) => id !== s);
    if (reach.length === 0) continue;
    const half = targetM / 2;
    const maxReach = Math.max(...reach.map(([, d]) => d));
    // Aim for a single lap when the network is large enough, otherwise use the far end and repeat laps.
    const aim = Math.min(half, maxReach);
    const turnCandidates = reach
      .filter(([, d]) => d >= aim * 0.6 && d <= aim * 1.4)
      .sort((x, y) => Math.abs(x[1] - aim) - Math.abs(y[1] - aim))
      .map(([id]) => id);
    const turns = turnCandidates.length ? spreadSample(turnCandidates, graph.cells, turnCandidates[0], 150, 5) : [];

    const outbound = dijkstra(graph, s, (i) => baseCost[i]);
    for (const t of turns) {
      const leg1 = walkBack(outbound.prev, s, t);
      if (!leg1) continue;
      const near = withNeighbours(leg1, graph.cells);
      const back = dijkstra(graph, t, (i) => {
        const e = graph.edges[i];
        return near.has(e.a) && near.has(e.b) ? baseCost[i] * 4 : baseCost[i];
      });
      const leg2 = walkBack(back.prev, t, s);
      if (!leg2) continue;
      const leg2Near = leg2.filter((id) => near.has(id)).length / leg2.length;
      const kind: RouteCandidate["kind"] = leg2Near > 0.8 ? "out-and-back" : leg2Near < 0.35 ? "loop" : "mixed";
      push(`${s}>${t}`, kind, [...leg1, ...leg2.slice(1)]);

      // Explicit out-and-back on the outbound leg, turned around at half the target
      // so it can match the distance exactly instead of repeating laps.
      const trimmed = trimToLength(graph, leg1, targetM / 2);
      if (trimmed.length > 1) push(`${s}>${t}~`, "out-and-back", [...trimmed, ...trimmed.slice(0, -1).reverse()]);
    }
  }

  if (candidates.length === 0) {
    notes.push("No route candidates could be generated from the graph.");
    return empty;
  }

  const mismatch = (c: RouteCandidate) => Math.abs(c.metrics.totalM - targetM) / targetM;
  const rankScore = (c: RouteCandidate) =>
    c.metrics.score - 40 * mismatch(c) - profile.hotspotRankPenalty * c.metrics.hotspotCells;
  candidates.sort((a, b) => rankScore(b) - rankScore(a));

  const picked: RouteCandidate[] = [];
  const pickedSets: Set<string>[] = [];
  for (const c of candidates) {
    const set = withNeighbours(c.cells, graph.cells);
    if (pickedSets.some((p) => jaccard(p, set) > 0.5)) continue;
    picked.push(c);
    pickedSets.push(set);
    if (picked.length === 3) break;
  }

  // Area centroid for describing where a route runs.
  const centroid: LatLng = [
    ids.reduce((s, id) => s + graph.cells[id].center[0], 0) / ids.length,
    ids.reduce((s, id) => s + graph.cells[id].center[1], 0) / ids.length,
  ];
  const describe = (c: RouteCandidate) => {
    const mid: LatLng = [
      c.path.reduce((s, p) => s + p[0], 0) / c.path.length,
      c.path.reduce((s, p) => s + p[1], 0) / c.path.length,
    ];
    const sector = haversineM(centroid, mid) < 80 ? "central" : compass(bearingDeg(centroid, mid));
    const kindLabel = c.kind === "loop" ? "Loop" : c.kind === "out-and-back" ? "Out-and-back" : "Partial loop";
    const laps = c.metrics.laps > 1 ? `, ${c.metrics.laps} laps of ${(c.metrics.lapM / 1000).toFixed(2)} km` : "";
    return `${kindLabel} in the ${sector} sector${laps}`;
  };

  // Baseline: the most exposed candidate of similar total distance.
  const similar = candidates.filter((c) => mismatch(c) <= 0.25);
  const pool = similar.length ? similar : candidates;
  const baseline = pool.reduce((w, c) => (c.metrics.meanPm25 > w.metrics.meanPm25 ? c : w), pool[0]);
  baseline.description = describe(baseline);
  const hotNote = baseline.metrics.hotspotCells > 0 ? `, which crosses ${baseline.metrics.hotspotCells} hotspot cell(s)` : "";

  const letters = ["A", "B", "C"];
  const comparisons: string[] = [];
  picked.forEach((c, i) => {
    c.rank = i + 1;
    c.description = describe(c);
    const cut = 1 - c.metrics.meanPm25 / baseline.metrics.meanPm25;
    if (c === baseline || cut < 0.01) {
      comparisons.push(`Route ${letters[i]} is the most-exposed option at this distance; no cleaner alternative exists in the data.`);
    } else {
      comparisons.push(
        `Route ${letters[i]} reduces PM2.5 exposure by ${(cut * 100).toFixed(0)}% ` +
          `(${c.metrics.meanPm25.toFixed(1)} vs ${baseline.metrics.meanPm25.toFixed(1)} µg/m³) ` +
          `compared with the most-exposed route of similar length (${lowerFirst(baseline.description)}${hotNote}).`,
      );
    }
  });

  if (picked.every((c) => c.metrics.laps > 1)) {
    const maxLap = Math.max(...candidates.map((c) => c.metrics.lapM));
    notes.push(
      `The mapped network supports laps up to ${(maxLap / 1000).toFixed(1)} km, so routes repeat laps to reach ${opts.targetKm} km.`,
    );
  }

  return { routes: picked, baseline, comparisons, timeFilter, graph, candidatesEvaluated: candidates.length, candidates, notes };
}
