import assert from "node:assert/strict";
import { test } from "node:test";
import { airZone, buildRouteCards } from "../insights";
import { loadDataset } from "../loadDataset";
import { cumulative, pointAt, repeatLaps, turnCues } from "../navigation";
import { recommendRoutes } from "../recommender";
import type { LatLng } from "../geo";

test("navigation: interpolation, laps and turn cues on an L-shaped path", () => {
  // ~111 m north, then ~110 m east: one right turn at the corner.
  const path: LatLng[] = [
    [-7.05, 110.44],
    [-7.0495, 110.44],
    [-7.049, 110.44],
    [-7.049, 110.4405],
    [-7.049, 110.441],
  ];
  const cum = cumulative(path);
  assert.ok(Math.abs(cum[2] - 111.2) < 1);
  assert.deepEqual(pointAt(path, cum, -5), path[0]);
  assert.deepEqual(pointAt(path, cum, 1e6), path[4]);
  const cues = turnCues(path, cum);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].dir, "kanan");
  assert.deepEqual(cues[0].at, path[2]);

  const back = [...path, ...path.slice(0, -1).reverse()];
  assert.ok(turnCues(back).some((c) => c.dir === "putar balik"));
  assert.equal(repeatLaps(back, 2).length, back.length * 2 - 1);
});

test("route cards on data_1.json: names, avoid route, comparisons", async () => {
  const ds = await loadDataset("data_1.json");
  const rec = recommendRoutes(ds, { targetKm: 5, profile: "general", preferredMin: 360, paceMinPerKm: 6.5 });
  const cards = buildRouteCards(rec, ds.points, 6.5);
  assert.equal(cards.length, 3);
  assert.equal(new Set(cards.map((c) => c.name)).size, 3, "names are unique");
  const avoid = cards.filter((c) => c.avoid);
  assert.equal(avoid.length, 1);
  assert.equal(avoid[0].tag.label, "Tidak Disarankan");
  for (const c of cards.filter((c) => !c.avoid)) {
    assert.ok(c.score > avoid[0].score);
    assert.ok(c.cleanerPct > 0 && c.advice.includes(`${c.cleanerPct}% `));
    assert.ok(c.hydrationMl >= 250);
  }
  assert.match(cards[0].bestTime ?? "", /^\d\d:\d\d – \d\d:\d\d WIB$/);
  // Roadside hotspot on Jl. Banyu Putih Raya reads as a polluted zone.
  assert.equal(airZone([-7.051779, 110.433071], ds.points).tone, "warning");
  assert.equal(airZone([-7.0, 110.0], ds.points).point, null);
});
