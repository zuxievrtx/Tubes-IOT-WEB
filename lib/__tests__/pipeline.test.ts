import assert from "node:assert/strict";
import { test } from "node:test";
import { calibratePm25, classifyAqi, classifyHeatIndex, runnerSafetyIndex } from "../calibration";
import { buildRouteGraph, processDataset } from "../dataProcessor";
import { HexGrid, haversineM } from "../geo";
import { loadDataset } from "../loadDataset";
import { recommendRoutes } from "../recommender";
import type { RawDataset, RawPoint } from "../types";

test("EPA correction matches the formula and floors at zero", () => {
  assert.equal(+calibratePm25(83, 95.5).toFixed(3), +(0.524 * 83 - 0.0862 * 95.5 + 5.75).toFixed(3));
  assert.equal(calibratePm25(0, 100), 0);
});

test("AQI breakpoints, including the 12.0/12.1 boundary", () => {
  assert.equal(classifyAqi(12.0), "GOOD");
  assert.equal(classifyAqi(12.05), "GOOD"); // truncated to 12.0
  assert.equal(classifyAqi(12.1), "MODERATE");
  assert.equal(classifyAqi(35.4), "MODERATE");
  assert.equal(classifyAqi(35.5), "USG");
  assert.equal(classifyAqi(55.5), "UNHEALTHY");
  assert.equal(classifyAqi(150.5), "VERY_UNHEALTHY");
});

test("heat index bands and RSI bounds", () => {
  assert.equal(classifyHeatIndex(26.0), "SAFE");
  assert.equal(classifyHeatIndex(30.0), "CAUTION");
  assert.equal(classifyHeatIndex(32.2), "EXTREME_CAUTION");
  assert.equal(runnerSafetyIndex(0, 20), 100);
  assert.equal(runnerSafetyIndex(500, 60), 0);
  assert.ok(runnerSafetyIndex(10, 30) > runnerSafetyIndex(40, 30));
});

test("hex grid cells are ~25 m across and round-trip their centre", () => {
  const g = new HexGrid({ lat: -7.05, lng: 110.44 }, 25);
  const c = g.cellOf([-7.0512, 110.4387]);
  const centre = g.center(c.q, c.r);
  assert.equal(g.cellOf(centre).id, c.id);
  const right = g.center(c.q + 1, c.r);
  assert.ok(Math.abs(haversineM(centre, right) - 25) < 0.1);
});

const pt = (t: number, lat: number, lng: number, extra: Partial<RawPoint["environment"]> = { rh_pct: 90, heat_index_c: 30, temp_c: 27 }): RawPoint => ({
  timestamp: t,
  air_quality: { category: "GOOD", humidity_corrected: true, pm10_0: 10, pm1_0: 5, pm2_5: 5, pm2_5_raw: 20 },
  environment: extra,
  location: { accuracy_m: 2, fix_age_ms: 300, lat, lng, speed_kmh: 20 },
});

const session = (start: number, pts: RawPoint[]) => ({
  meta: { gateway: "g", schema_version: 3, sensor_node: "s", started_at: start, survey_mode: "motor", track_name: "T", uid: "u" },
  points: Object.fromEntries(pts.map((p, i) => [`k${start}-${i}`, p])),
});

test("sessions merge on proximity and stay apart on long gaps", () => {
  const near: RawDataset = {
    wardriving_sessions: {
      a: session(0, [pt(0, -7.05, 110.44), pt(3000, -7.0501, 110.44)]),
      b: session(30_000, [pt(30_000, -7.0502, 110.44), pt(33_000, -7.0503, 110.44)]),
    },
  };
  const merged = processDataset(near);
  assert.equal(merged.traces.length, 1);
  assert.equal(merged.audit.joins[0].rule, "proximity");

  const far: RawDataset = {
    wardriving_sessions: {
      a: session(0, [pt(0, -7.05, 110.44)]),
      b: session(300_000, [pt(300_000, -7.0501, 110.44)]),
    },
  };
  assert.equal(processDataset(far).traces.length, 2);
});

test("missing RH is filled from the nearest reading and still calibrated", () => {
  const ds = processDataset({
    wardriving_sessions: { a: session(0, [pt(0, -7.05, 110.44), pt(3000, -7.0501, 110.44, { thermal_comfort: "UNKNOWN" })]) },
  });
  const p = ds.points[1];
  assert.equal(p.envImputed, true);
  assert.equal(p.rhPct, 90);
  assert.equal(+p.pm25Cal.toFixed(3), +calibratePm25(20, 90).toFixed(3));
});

test("data_1.json: merge, recalibration and recommendations", async () => {
  const ds = await loadDataset("data_1.json");
  assert.equal(ds.traces.length, 1);
  assert.equal(ds.audit.joins[0].rule, "kinematic");
  assert.equal(ds.points.length, 437);
  const worst = ds.points.reduce((w, p) => (p.pm25Raw > w.pm25Raw ? p : w));
  assert.equal(worst.pm25Raw, 83);
  assert.equal(worst.aqi, "USG");

  const graph = buildRouteGraph(ds.points, ds.gridOrigin, ds.cellSizeM);
  assert.ok(Object.values(graph.cells).some((c) => c.passes > 1), "repeat passes aggregate into shared cells");

  for (const profile of ["general", "sensitive"] as const) {
    const rec = recommendRoutes(ds, { targetKm: 5, profile, preferredMin: 360, paceMinPerKm: 6.5 });
    assert.equal(rec.routes.length, 3);
    for (const r of rec.routes) {
      assert.ok(Math.abs(r.metrics.totalM - 5000) / 5000 < 0.25);
      assert.ok(r.metrics.meanPm25 <= rec.baseline!.metrics.meanPm25);
    }
  }
  const evening = recommendRoutes(ds, { targetKm: 3, profile: "general", preferredMin: 18 * 60, paceMinPerKm: 6.5 });
  assert.equal(evening.timeFilter.matched, false);
});
