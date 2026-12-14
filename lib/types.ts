import type { AqiCategory, ThermalClass } from "./calibration";
import type { GridOrigin, LatLng } from "./geo";

/* ---------- Raw schema_version 3 ---------- */

export interface RawPoint {
  air_quality: {
    category: string;
    humidity_corrected: boolean;
    pm10_0: number;
    pm1_0: number;
    pm2_5: number;
    pm2_5_raw: number;
  };
  device_info?: { gateway?: string; sensor_node?: string };
  environment?: {
    heat_index_c?: number;
    rh_pct?: number;
    temp_c?: number;
    thermal_comfort?: string;
  };
  location: {
    accuracy_m: number;
    fix_age_ms: number;
    lat: number;
    lng: number;
    speed_kmh: number;
  };
  timestamp: number;
}

export interface RawSession {
  meta: {
    gateway: string;
    schema_version: number;
    sensor_node: string;
    started_at: number;
    survey_mode: string;
    track_name: string;
    uid: string;
  };
  points: Record<string, RawPoint>;
  summary?: {
    ended_at: number;
    points_accepted: number;
    points_rejected: Record<string, number>;
  };
}

export interface RawDataset {
  wardriving_sessions: Record<string, RawSession>;
}

/* ---------- Processed ---------- */

export interface ProcessedPoint {
  key: string;
  sessionId: string;
  traceId: string;
  /** Epoch ms. */
  t: number;
  lat: number;
  lng: number;
  accuracyM: number;
  speedKmh: number;
  pm1: number;
  pm10: number;
  pm25Raw: number;
  /** Value written by the device's own humidity correction. */
  pm25Device: number;
  /** US EPA corrected value. */
  pm25Cal: number;
  aqi: AqiCategory;
  aqiDevice: string;
  rhPct: number;
  tempC: number | null;
  heatIndexC: number;
  thermal: ThermalClass;
  thermalDevice: string;
  /** RH / temperature / heat index borrowed from a neighbouring reading. */
  envImputed: boolean;
  /** Runner Safety Index, general profile. */
  rsi: number;
  /** Cumulative distance along the merged trace, metres. */
  distM: number;
  /** Hex cell id, or null when the fix is too inaccurate for the graph. */
  cellId: string | null;
  hotspot: boolean;
}

export interface JoinDecision {
  fromSession: string;
  toSession: string;
  gapS: number;
  distanceM: number;
  impliedKmh: number;
  nearbyMaxKmh: number;
  merged: boolean;
  rule: "proximity" | "kinematic" | "none";
  reason: string;
}

export interface Trace {
  id: string;
  sessionIds: string[];
  trackName: string;
  surveyMode: string;
  startT: number;
  endT: number;
  distanceM: number;
  pointCount: number;
}

export interface AuditReport {
  sessions: number;
  rawPoints: number;
  invalidPoints: number;
  duplicatePoints: number;
  uncalibratablePoints: number;
  envImputedPoints: number;
  graphEligiblePoints: number;
  hotspotPoints: number;
  deviceCorrectionRemovedPct: { min: number; max: number };
  aqiDevice: Record<string, number>;
  aqiRecalibrated: Record<AqiCategory, number>;
  thermalDevice: Record<string, number>;
  thermalRecomputed: Record<ThermalClass, number>;
  pm25Cal: { min: number; mean: number; max: number };
  pm25Device: { min: number; mean: number; max: number };
  joins: JoinDecision[];
}

export interface ProcessedDataset {
  generatedAt: number;
  gridOrigin: GridOrigin;
  cellSizeM: number;
  traces: Trace[];
  points: ProcessedPoint[];
  audit: AuditReport;
}

/* ---------- Route Health Graph ---------- */

export interface CellPass {
  traceId: string;
  startT: number;
  n: number;
  pm25Cal: number;
  heatIndexC: number;
}

export interface GraphCell {
  id: string;
  q: number;
  r: number;
  center: LatLng;
  polygon: LatLng[];
  samples: number;
  passes: number;
  /** Means of per-pass means, so a slow pass does not outweigh a fast one. */
  pm25Cal: number;
  pm25RawMax: number;
  heatIndexC: number;
  rsi: number;
  aqi: AqiCategory;
  thermal: ThermalClass;
  hotspot: boolean;
  firstT: number;
  lastT: number;
}

export interface GraphEdge {
  a: string;
  b: string;
  lengthM: number;
  /** "trace" = observed movement between cells; "adjacent" = neighbouring occupied hexes. */
  kind: "trace" | "adjacent";
  traversals: number;
}

export interface RouteGraph {
  cells: Record<string, GraphCell>;
  edges: GraphEdge[];
  adjacency: Record<string, { to: string; edge: number }[]>;
  pointsUsed: number;
}

export interface Hotspot {
  cellId: string;
  center: LatLng;
  count: number;
  maxRaw: number;
  maxCal: number;
  firstT: number;
}
