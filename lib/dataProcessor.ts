/**
 * Ingestion pipeline for schema_version 3 wardriving sessions.
 *
 *  1. Validate and sort points per session.
 *  2. Merge sessions split by short disconnects into continuous traces.
 *  3. Fill short RH / heat-index dropouts from the nearest valid reading.
 *  4. Recalibrate PM2.5 (US EPA), reclassify AQI and heat stress, compute RSI.
 *  5. Assign fixes with accuracy <= 5 m to 25 m hexagons.
 *
 * `buildRouteGraph` then aggregates hexagons into the Route Health Graph. It is
 * kept separate so the client can rebuild the graph for a time-of-day filter.
 */

import {
  AQI_CATEGORIES,
  THERMAL_CLASSES,
  calibratePm25,
  classifyAqi,
  classifyHeatIndex,
  runnerSafetyIndex,
  type AqiCategory,
  type ThermalClass,
} from "./calibration";
import { PIPELINE_CONFIG, type PipelineConfig } from "./config";
import { HexGrid, haversineM, type GridOrigin } from "./geo";
import type {
  AuditReport,
  CellPass,
  GraphCell,
  GraphEdge,
  Hotspot,
  JoinDecision,
  ProcessedDataset,
  ProcessedPoint,
  RawDataset,
  RawPoint,
  RawSession,
  RouteGraph,
  Trace,
} from "./types";

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function isValidPoint(p: RawPoint | undefined): p is RawPoint {
  if (!p || !p.location || !p.air_quality) return false;
  const { lat, lng, accuracy_m, speed_kmh } = p.location;
  return (
    isNum(p.timestamp) &&
    isNum(lat) &&
    isNum(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    isNum(accuracy_m) &&
    isNum(speed_kmh) &&
    isNum(p.air_quality.pm2_5_raw) &&
    p.air_quality.pm2_5_raw >= 0
  );
}

interface SortedSession {
  id: string;
  session: RawSession;
  points: { key: string; p: RawPoint }[];
}

function stats(values: number[]) {
  if (values.length === 0) return { min: 0, mean: 0, max: 0 };
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return { min, mean: sum / values.length, max };
}

function countBy<T extends string>(values: string[], seed: readonly T[] = []): Record<T, number> {
  const out = Object.fromEntries(seed.map((k) => [k, 0])) as Record<string, number>;
  for (const v of values) out[v] = (out[v] ?? 0) + 1;
  return out as Record<T, number>;
}

/* ------------------------------------------------------------------ */
/* Session merging                                                     */
/* ------------------------------------------------------------------ */

function decideJoin(a: SortedSession, b: SortedSession, cfg: PipelineConfig["join"]): JoinDecision {
  const last = a.points[a.points.length - 1].p;
  const first = b.points[0].p;
  const gapS = (first.timestamp - last.timestamp) / 1000;
  const distanceM = haversineM([last.location.lat, last.location.lng], [first.location.lat, first.location.lng]);
  const impliedKmh = gapS > 0 ? (distanceM / gapS) * 3.6 : Infinity;
  const nearby = [
    ...a.points.slice(-cfg.kinematicWindow),
    ...b.points.slice(0, cfg.kinematicWindow),
  ].map((x) => x.p.location.speed_kmh);
  const nearbyMaxKmh = Math.max(0, ...nearby);

  const base = { fromSession: a.id, toSession: b.id, gapS, distanceM, impliedKmh, nearbyMaxKmh };
  const ma = a.session.meta;
  const mb = b.session.meta;

  if (ma.uid !== mb.uid || ma.sensor_node !== mb.sensor_node || ma.track_name !== mb.track_name) {
    return { ...base, merged: false, rule: "none", reason: "different user, sensor or track" };
  }
  if (gapS < 0) return { ...base, merged: false, rule: "none", reason: "sessions overlap in time" };
  if (gapS >= cfg.maxGapS) {
    return { ...base, merged: false, rule: "none", reason: `gap ${gapS.toFixed(0)} s >= ${cfg.maxGapS} s` };
  }
  if (distanceM < cfg.maxDistanceM) {
    return { ...base, merged: true, rule: "proximity", reason: `${distanceM.toFixed(1)} m < ${cfg.maxDistanceM} m` };
  }
  if (cfg.kinematicFallback && impliedKmh <= nearbyMaxKmh * cfg.kinematicSpeedFactor) {
    return {
      ...base,
      merged: true,
      rule: "kinematic",
      reason:
        `${distanceM.toFixed(1)} m exceeds ${cfg.maxDistanceM} m, but covering it in ${gapS.toFixed(0)} s ` +
        `needs only ${impliedKmh.toFixed(1)} km/h (nearby max ${nearbyMaxKmh.toFixed(1)} km/h)`,
    };
  }
  return {
    ...base,
    merged: false,
    rule: "none",
    reason: `${distanceM.toFixed(1)} m >= ${cfg.maxDistanceM} m and not explained by recorded speed`,
  };
}

/* ------------------------------------------------------------------ */
/* Main pipeline                                                       */
/* ------------------------------------------------------------------ */

export function processDataset(raw: RawDataset, cfg: PipelineConfig = PIPELINE_CONFIG): ProcessedDataset {
  const sessionsIn = raw?.wardriving_sessions;
  if (!sessionsIn || typeof sessionsIn !== "object") {
    throw new Error("Dataset is missing `wardriving_sessions`");
  }

  let rawPoints = 0;
  let invalidPoints = 0;
  let duplicatePoints = 0;

  const sessions: SortedSession[] = [];
  for (const [id, session] of Object.entries(sessionsIn)) {
    const entries = Object.entries(session.points ?? {});
    rawPoints += entries.length;
    const seen = new Set<number>();
    const points: { key: string; p: RawPoint }[] = [];
    for (const [key, p] of entries.sort((x, y) => x[1].timestamp - y[1].timestamp)) {
      if (!isValidPoint(p)) {
        invalidPoints++;
        continue;
      }
      if (seen.has(p.timestamp)) {
        duplicatePoints++;
        continue;
      }
      seen.add(p.timestamp);
      points.push({ key, p });
    }
    if (points.length > 0) sessions.push({ id, session, points });
  }
  sessions.sort((a, b) => a.points[0].p.timestamp - b.points[0].p.timestamp);
  if (sessions.length === 0) throw new Error("Dataset contains no valid points");

  // 1. Merge split sessions into traces.
  const joins: JoinDecision[] = [];
  const groups: SortedSession[][] = [[sessions[0]]];
  for (let i = 1; i < sessions.length; i++) {
    const current = groups[groups.length - 1];
    const decision = decideJoin(current[current.length - 1], sessions[i], cfg.join);
    joins.push(decision);
    if (decision.merged) current.push(sessions[i]);
    else groups.push([sessions[i]]);
  }

  // Grid origin: mean of all fixes, rounded so the grid is stable across runs.
  const allRaw = sessions.flatMap((s) => s.points);
  const gridOrigin: GridOrigin = {
    lat: Math.round((allRaw.reduce((s, x) => s + x.p.location.lat, 0) / allRaw.length) * 1e3) / 1e3,
    lng: Math.round((allRaw.reduce((s, x) => s + x.p.location.lng, 0) / allRaw.length) * 1e3) / 1e3,
  };
  const grid = new HexGrid(gridOrigin, cfg.grid.cellSizeM);

  const traces: Trace[] = [];
  const points: ProcessedPoint[] = [];
  let uncalibratablePoints = 0;
  const deviceRemoved: number[] = [];

  for (const group of groups) {
    const traceId = group.length > 1 ? `${group[0].id}+${group.length - 1}` : group[0].id;
    const flat = group.flatMap((s) => s.points.map((x) => ({ ...x, sessionId: s.id })));

    // 2. Environment imputation: nearest valid reading within the time limit.
    const validEnvIdx = flat
      .map((x, i) => (isNum(x.p.environment?.rh_pct) && isNum(x.p.environment?.heat_index_c) ? i : -1))
      .filter((i) => i >= 0);

    let dist = 0;
    for (let i = 0; i < flat.length; i++) {
      const { key, p, sessionId } = flat[i];
      let env = p.environment;
      let envImputed = false;
      if (!isNum(env?.rh_pct) || !isNum(env?.heat_index_c)) {
        let best = -1;
        let bestDt = Infinity;
        for (const j of validEnvIdx) {
          const dt = Math.abs(flat[j].p.timestamp - p.timestamp);
          if (dt < bestDt) {
            bestDt = dt;
            best = j;
          }
        }
        if (best < 0 || bestDt > cfg.imputation.maxEnvGapMs) {
          uncalibratablePoints++;
          continue;
        }
        env = flat[best].p.environment;
        envImputed = true;
      }
      const rhPct = env!.rh_pct!;
      const heatIndexC = env!.heat_index_c!;
      const tempC = isNum(env!.temp_c) ? env!.temp_c : null;

      const prev = points.length > 0 ? points[points.length - 1] : undefined;
      if (prev && prev.traceId === traceId) dist += haversineM([prev.lat, prev.lng], [p.location.lat, p.location.lng]);

      const aq = p.air_quality;
      if (aq.humidity_corrected && aq.pm2_5_raw > 0) deviceRemoved.push(1 - aq.pm2_5 / aq.pm2_5_raw);

      const pm25Cal = calibratePm25(aq.pm2_5_raw, rhPct);
      const eligible = p.location.accuracy_m <= cfg.grid.maxAccuracyM;
      points.push({
        key,
        sessionId,
        traceId,
        t: p.timestamp,
        lat: p.location.lat,
        lng: p.location.lng,
        accuracyM: p.location.accuracy_m,
        speedKmh: p.location.speed_kmh,
        pm1: aq.pm1_0,
        pm10: aq.pm10_0,
        pm25Raw: aq.pm2_5_raw,
        pm25Device: aq.pm2_5,
        pm25Cal,
        aqi: classifyAqi(pm25Cal),
        aqiDevice: aq.category,
        rhPct,
        tempC,
        heatIndexC,
        thermal: classifyHeatIndex(heatIndexC),
        thermalDevice: p.environment?.thermal_comfort ?? "UNKNOWN",
        envImputed,
        rsi: runnerSafetyIndex(pm25Cal, heatIndexC),
        distM: dist,
        cellId: eligible ? grid.cellOf([p.location.lat, p.location.lng]).id : null,
        hotspot: aq.pm2_5_raw > cfg.hotspot.rawPm25Threshold,
      });
    }

    const tracePts = points.filter((x) => x.traceId === traceId);
    if (tracePts.length === 0) continue;
    traces.push({
      id: traceId,
      sessionIds: group.map((s) => s.id),
      trackName: group[0].session.meta.track_name,
      surveyMode: group[0].session.meta.survey_mode,
      startT: tracePts[0].t,
      endT: tracePts[tracePts.length - 1].t,
      distanceM: tracePts[tracePts.length - 1].distM,
      pointCount: tracePts.length,
    });
  }

  const audit: AuditReport = {
    sessions: sessions.length,
    rawPoints,
    invalidPoints,
    duplicatePoints,
    uncalibratablePoints,
    envImputedPoints: points.filter((p) => p.envImputed).length,
    graphEligiblePoints: points.filter((p) => p.cellId !== null).length,
    hotspotPoints: points.filter((p) => p.hotspot).length,
    deviceCorrectionRemovedPct: {
      min: Math.min(...deviceRemoved) * 100,
      max: Math.max(...deviceRemoved) * 100,
    },
    aqiDevice: countBy(points.map((p) => p.aqiDevice)),
    aqiRecalibrated: countBy<AqiCategory>(points.map((p) => p.aqi), AQI_CATEGORIES),
    thermalDevice: countBy(points.map((p) => p.thermalDevice)),
    thermalRecomputed: countBy<ThermalClass>(points.map((p) => p.thermal), THERMAL_CLASSES),
    pm25Cal: stats(points.map((p) => p.pm25Cal)),
    pm25Device: stats(points.map((p) => p.pm25Device)),
    joins,
  };

  return { generatedAt: Date.now(), gridOrigin, cellSizeM: cfg.grid.cellSizeM, traces, points, audit };
}

/* ------------------------------------------------------------------ */
/* Time-of-day filtering                                               */
/* ------------------------------------------------------------------ */

/** Minutes after local midnight in the survey timezone. */
export function localMinuteOfDay(t: number, utcOffsetMin = PIPELINE_CONFIG.utcOffsetMin): number {
  const m = Math.floor((t / 60_000 + utcOffsetMin) % 1440);
  return m < 0 ? m + 1440 : m;
}

export interface TimeFilterResult {
  points: ProcessedPoint[];
  matched: boolean;
  coverage: { fromMin: number; toMin: number };
}

/**
 * Keep points recorded within ±windowMin of the preferred local time. When the
 * window contains no data, all points are returned and `matched` is false so the
 * UI can say the recommendation is based on a different time of day.
 */
export function filterByTimeOfDay(points: ProcessedPoint[], preferredMin: number, windowMin = 90): TimeFilterResult {
  const minutes = points.map((p) => localMinuteOfDay(p.t));
  const coverage = { fromMin: Math.min(...minutes), toMin: Math.max(...minutes) };
  const kept = points.filter((_, i) => {
    const d = Math.abs(minutes[i] - preferredMin);
    return Math.min(d, 1440 - d) <= windowMin;
  });
  return kept.length > 0 ? { points: kept, matched: true, coverage } : { points, matched: false, coverage };
}

/* ------------------------------------------------------------------ */
/* Route Health Graph                                                  */
/* ------------------------------------------------------------------ */

const HEX_NEIGHBOURS: [number, number][] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

export function buildRouteGraph(
  points: ProcessedPoint[],
  gridOrigin: GridOrigin,
  cellSizeM: number = PIPELINE_CONFIG.grid.cellSizeM,
  cfg: PipelineConfig = PIPELINE_CONFIG,
): RouteGraph {
  const grid = new HexGrid(gridOrigin, cellSizeM);
  const eligible = points.filter((p) => p.cellId !== null);

  // Passes: contiguous runs of one trace inside one cell.
  const passes = new Map<string, CellPass[]>();
  const rawMax = new Map<string, number>();
  const hot = new Set<string>();
  const sampleCount = new Map<string, number>();
  let run: { cell: string; trace: string; pts: ProcessedPoint[] } | null = null;
  const flush = () => {
    if (!run) return;
    const n = run.pts.length;
    const list = passes.get(run.cell) ?? [];
    list.push({
      traceId: run.trace,
      startT: run.pts[0].t,
      n,
      pm25Cal: run.pts.reduce((s, p) => s + p.pm25Cal, 0) / n,
      heatIndexC: run.pts.reduce((s, p) => s + p.heatIndexC, 0) / n,
    });
    passes.set(run.cell, list);
  };
  for (const p of eligible) {
    const cell = p.cellId!;
    rawMax.set(cell, Math.max(rawMax.get(cell) ?? 0, p.pm25Raw));
    sampleCount.set(cell, (sampleCount.get(cell) ?? 0) + 1);
    if (p.hotspot) hot.add(cell);
    if (!run || run.cell !== cell || run.trace !== p.traceId) {
      flush();
      run = { cell, trace: p.traceId, pts: [p] };
    } else run.pts.push(p);
  }
  flush();

  const cells: Record<string, GraphCell> = {};
  for (const [id, list] of passes) {
    const [q, r] = id.split(":").map(Number);
    const pm25Cal = list.reduce((s, x) => s + x.pm25Cal, 0) / list.length;
    const heatIndexC = list.reduce((s, x) => s + x.heatIndexC, 0) / list.length;
    cells[id] = {
      id,
      q,
      r,
      center: grid.center(q, r),
      polygon: grid.polygon(q, r),
      samples: sampleCount.get(id) ?? 0,
      passes: list.length,
      pm25Cal,
      pm25RawMax: rawMax.get(id) ?? 0,
      heatIndexC,
      rsi: runnerSafetyIndex(pm25Cal, heatIndexC),
      aqi: classifyAqi(pm25Cal),
      thermal: classifyHeatIndex(heatIndexC),
      hotspot: hot.has(id),
      firstT: Math.min(...list.map((x) => x.startT)),
      lastT: Math.max(...list.map((x) => x.startT)),
    };
  }

  const edgeIndex = new Map<string, number>();
  const edges: GraphEdge[] = [];
  const addEdge = (a: string, b: string, kind: GraphEdge["kind"]) => {
    if (a === b) return;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    const existing = edgeIndex.get(k);
    if (existing !== undefined) {
      if (kind === "trace") {
        edges[existing].traversals++;
        edges[existing].kind = "trace";
      }
      return;
    }
    edgeIndex.set(k, edges.length);
    edges.push({
      a,
      b,
      lengthM: haversineM(cells[a].center, cells[b].center),
      kind,
      traversals: kind === "trace" ? 1 : 0,
    });
  };

  // Observed movement between consecutive eligible fixes of the same trace.
  for (let i = 1; i < eligible.length; i++) {
    const p0 = eligible[i - 1];
    const p1 = eligible[i];
    if (p0.traceId !== p1.traceId) continue;
    if (haversineM([p0.lat, p0.lng], [p1.lat, p1.lng]) > cfg.graph.maxEdgeM) continue;
    addEdge(p0.cellId!, p1.cellId!, "trace");
  }
  // Join neighbouring occupied hexes so passes offset by GPS jitter share a corridor.
  for (const c of Object.values(cells)) {
    for (const [dq, dr] of HEX_NEIGHBOURS) {
      const n = `${c.q + dq}:${c.r + dr}`;
      if (cells[n]) addEdge(c.id, n, "adjacent");
    }
  }

  const adjacency: RouteGraph["adjacency"] = {};
  for (const id of Object.keys(cells)) adjacency[id] = [];
  edges.forEach((e, i) => {
    adjacency[e.a].push({ to: e.b, edge: i });
    adjacency[e.b].push({ to: e.a, edge: i });
  });

  return { cells, edges, adjacency, pointsUsed: eligible.length };
}

/** Hotspots aggregated per hexagon (points without a cell are grouped by their own position). */
export function findHotspots(points: ProcessedPoint[], graph: RouteGraph): Hotspot[] {
  const byCell = new Map<string, ProcessedPoint[]>();
  for (const p of points) {
    if (!p.hotspot) continue;
    const id = p.cellId ?? `pt:${p.key}`;
    byCell.set(id, [...(byCell.get(id) ?? []), p]);
  }
  return [...byCell.entries()]
    .map(([cellId, pts]) => ({
      cellId,
      center: graph.cells[cellId]?.center ?? ([pts[0].lat, pts[0].lng] as [number, number]),
      count: pts.length,
      maxRaw: Math.max(...pts.map((p) => p.pm25Raw)),
      maxCal: Math.max(...pts.map((p) => p.pm25Cal)),
      firstT: Math.min(...pts.map((p) => p.t)),
    }))
    .sort((a, b) => b.maxRaw - a.maxRaw);
}

/**
 * Chain hotspots whose centres are within `linkM` of each other into one zone so
 * a polluted road stretch shows as one marker, placed at its worst reading.
 */
export function clusterHotspots(hotspots: Hotspot[], linkM = 60): (Hotspot & { cells: number })[] {
  const parent = hotspots.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < hotspots.length; i++)
    for (let j = i + 1; j < hotspots.length; j++)
      if (haversineM(hotspots[i].center, hotspots[j].center) <= linkM) parent[find(i)] = find(j);
  const groups = new Map<number, Hotspot[]>();
  hotspots.forEach((h, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), h]));
  return [...groups.values()]
    .map((g) => {
      const worst = g.reduce((w, h) => (h.maxRaw > w.maxRaw ? h : w));
      return {
        ...worst,
        count: g.reduce((s, h) => s + h.count, 0),
        firstT: Math.min(...g.map((h) => h.firstT)),
        cells: g.length,
      };
    })
    .sort((a, b) => b.maxRaw - a.maxRaw);
}
