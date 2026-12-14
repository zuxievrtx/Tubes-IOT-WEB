"""Quick, dependency-free audit of data_1.json (independent of the TS pipeline)."""
import json, math, sys
from collections import Counter, defaultdict

path = sys.argv[1] if len(sys.argv) > 1 else "data_1.json"
raw = json.load(open(path, encoding="utf-8"))["wardriving_sessions"]

def hav(a, b):
    R = 6371008.8
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

def epa(raw_pm, rh):
    return max(0.0, 0.524 * raw_pm - 0.0862 * rh + 5.75)

def cat(pm):
    pm = math.floor(pm * 10) / 10  # EPA truncates to 0.1 before lookup
    if pm <= 12.0: return "GOOD"
    if pm <= 35.4: return "MODERATE"
    if pm <= 55.4: return "USG"
    if pm <= 150.4: return "UNHEALTHY"
    return "VERY_UNHEALTHY+"

sessions = []
for sid, s in sorted(raw.items(), key=lambda kv: kv[1]["meta"]["started_at"]):
    pts = sorted(s["points"].values(), key=lambda p: p["timestamp"])
    sessions.append((sid, s, pts))

print("== Sessions ==")
for sid, s, pts in sessions:
    d = sum(hav((a["location"]["lat"], a["location"]["lng"]), (b["location"]["lat"], b["location"]["lng"])) for a, b in zip(pts, pts[1:]))
    print(f"{sid}: {len(pts)} pts, {(pts[-1]['timestamp']-pts[0]['timestamp'])/1000:.0f}s, {d:.0f} m, summary.accepted={s['summary']['points_accepted']}")

print("\n== Session gaps ==")
for (ia, sa, pa), (ib, sb, pb) in zip(sessions, sessions[1:]):
    gap_meta = (sb["meta"]["started_at"] - sa["summary"]["ended_at"]) / 1000
    gap_pts = (pb[0]["timestamp"] - pa[-1]["timestamp"]) / 1000
    la, lb = pa[-1]["location"], pb[0]["location"]
    dist = hav((la["lat"], la["lng"]), (lb["lat"], lb["lng"]))
    print(f"{ia} -> {ib}: ended->started {gap_meta:.1f}s, last->first point {gap_pts:.1f}s, {dist:.1f} m apart, implied {dist/gap_pts*3.6:.1f} km/h")

all_pts = [p for _, _, pts in sessions for p in pts]
last_rh = None
missing_env = 0
rows = []
for p in all_pts:
    env, aq = p.get("environment", {}), p["air_quality"]
    rh = env.get("rh_pct")
    imputed = False
    if rh is None:
        missing_env += 1
        rh, imputed = last_rh, True
    else:
        last_rh = rh
    cal = epa(aq["pm2_5_raw"], rh)
    rows.append((p, cal, imputed))

print(f"\n== Points: {len(all_pts)}, missing RH/heat index: {missing_env} (forward-filled) ==")
dev_ratio = [1 - p["air_quality"]["pm2_5"] / p["air_quality"]["pm2_5_raw"] for p, _, _ in rows if p["air_quality"].get("humidity_corrected")]
print(f"Device humidity correction removed {min(dev_ratio)*100:.0f}-{max(dev_ratio)*100:.0f}% of raw PM2.5")
print("Device category  :", dict(Counter(p["air_quality"]["category"] for p, _, _ in rows)))
print("Recalibrated cat :", dict(Counter(cat(c) for _, c, _ in rows)))
cals = [c for _, c, _ in rows]
print(f"pm2_5_calibrated: min {min(cals):.1f}, mean {sum(cals)/len(cals):.1f}, max {max(cals):.1f}")
print("raw > 60:", sum(p["air_quality"]["pm2_5_raw"] > 60 for p, _, _ in rows))
worst = max(rows, key=lambda r: r[0]["air_quality"]["pm2_5_raw"])
print(f"Worst raw: raw {worst[0]['air_quality']['pm2_5_raw']} device {worst[0]['air_quality']['pm2_5']} -> calibrated {worst[1]:.1f} ({cat(worst[1])})")

# ~25 m clusters via simple metric grid (quick look only; TS pipeline uses hexagons)
lat0 = sum(p["location"]["lat"] for p in all_pts) / len(all_pts)
mx = 111320 * math.cos(math.radians(lat0))
cells = defaultdict(list)
for p, c, _ in rows:
    if p["location"]["accuracy_m"] > 5: continue
    key = (round(p["location"]["lat"] * 110574 / 25), round(p["location"]["lng"] * mx / 25))
    cells[key].append((p, c))
agg = []
for k, v in cells.items():
    lat = sum(p["location"]["lat"] for p, _ in v) / len(v)
    lng = sum(p["location"]["lng"] for p, _ in v) / len(v)
    agg.append((sum(c for _, c in v) / len(v), len(v), lat, lng))
agg.sort()
print(f"\n== {len(agg)} cells (accuracy <= 5 m) ==")
print("Cleanest 5:")
for a in agg[:5]: print(f"  {a[0]:5.1f} ug/m3 n={a[1]} @ {a[2]:.6f},{a[3]:.6f}")
print("Most polluted 5:")
for a in agg[-5:][::-1]: print(f"  {a[0]:5.1f} ug/m3 n={a[1]} @ {a[2]:.6f},{a[3]:.6f}")
