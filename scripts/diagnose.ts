/** Runs the production pipeline on a dataset and prints the audit. Usage: npm run diagnose [file] */
import { buildRouteGraph, findHotspots, localMinuteOfDay } from "../lib/dataProcessor";
import { loadDataset } from "../lib/loadDataset";
import { recommendRoutes } from "../lib/recommender";

const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

const ds = await loadDataset(process.argv[2]);
const a = ds.audit;

console.log("== Audit ==");
console.log(`sessions ${a.sessions}, raw points ${a.rawPoints}, invalid ${a.invalidPoints}, duplicates ${a.duplicatePoints}`);
console.log(`env imputed ${a.envImputedPoints}, uncalibratable ${a.uncalibratablePoints}, graph-eligible ${a.graphEligiblePoints}`);
console.log(`device correction removed ${a.deviceCorrectionRemovedPct.min.toFixed(0)}-${a.deviceCorrectionRemovedPct.max.toFixed(0)}% of raw`);
console.log("AQI device      ", a.aqiDevice);
console.log("AQI recalibrated", a.aqiRecalibrated);
console.log("Thermal device  ", a.thermalDevice);
console.log("Thermal NWS     ", a.thermalRecomputed);
console.log(`pm2_5 device mean ${a.pm25Device.mean.toFixed(1)} max ${a.pm25Device.max.toFixed(1)}; calibrated mean ${a.pm25Cal.mean.toFixed(1)} max ${a.pm25Cal.max.toFixed(1)}`);
for (const j of a.joins) console.log(`join ${j.fromSession} -> ${j.toSession}: ${j.merged ? "MERGED" : "kept separate"} [${j.rule}] ${j.reason}`);

console.log("\n== Traces ==");
for (const t of ds.traces) {
  console.log(`${t.id}: ${t.pointCount} pts, ${(t.distanceM / 1000).toFixed(2)} km, ${fmtMin(localMinuteOfDay(t.startT))}-${fmtMin(localMinuteOfDay(t.endT))} WIB`);
}

const g = buildRouteGraph(ds.points, ds.gridOrigin, ds.cellSizeM);
const cells = Object.values(g.cells).sort((x, y) => x.pm25Cal - y.pm25Cal);
console.log(`\n== Route Health Graph: ${cells.length} cells, ${g.edges.length} edges (${g.edges.filter((e) => e.kind === "trace").length} observed) ==`);
const show = (c: (typeof cells)[number]) =>
  `  ${c.pm25Cal.toFixed(1).padStart(5)} µg/m³  HI ${c.heatIndexC.toFixed(1)}  RSI ${c.rsi.toFixed(0)}  passes ${c.passes}  @ ${c.center[0].toFixed(6)},${c.center[1].toFixed(6)}`;
console.log("Cleanest cells:");
cells.slice(0, 5).forEach((c) => console.log(show(c)));
console.log("Most polluted cells:");
cells.slice(-5).reverse().forEach((c) => console.log(show(c)));
console.log(`Multi-pass cells: ${cells.filter((c) => c.passes > 1).length}`);

const hs = findHotspots(ds.points, g);
console.log(`\n== Hotspots (raw > 60): ${hs.length} cells ==`);
hs.forEach((h) => console.log(`  raw max ${h.maxRaw}, calibrated ${h.maxCal.toFixed(1)}, n=${h.count} @ ${h.center[0].toFixed(6)},${h.center[1].toFixed(6)}`));

for (const profile of ["general", "sensitive"] as const) {
  for (const targetKm of [3, 5]) {
    const t0 = performance.now();
    const rec = recommendRoutes(ds, { targetKm, profile, preferredMin: 6 * 60, paceMinPerKm: 6.5 });
    console.log(`\n== Recommend ${targetKm} km / ${profile} (${rec.candidatesEvaluated} candidates, ${(performance.now() - t0).toFixed(0)} ms) ==`);
    rec.routes.forEach((r, i) => {
      const m = r.metrics;
      console.log(
        `  ${"ABC"[i]}: ${r.description}; ${(m.totalM / 1000).toFixed(2)} km, PM ${m.meanPm25.toFixed(1)}, HI max ${m.maxHeatIndex.toFixed(1)} (${m.thermal}), score ${m.score.toFixed(1)}, hotspots ${m.hotspotCells}, dose ${m.inhaledUg.toFixed(0)} µg`,
      );
    });
    rec.comparisons.forEach((c) => console.log("  " + c));
    rec.notes.forEach((n) => console.log("  note: " + n));
  }
}
