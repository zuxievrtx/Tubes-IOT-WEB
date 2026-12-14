"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import LazyMap from "./LazyMap";
import { Icon, TONE } from "./ui";
import { fmtPace } from "@/lib/format";
import { haversineM, type LatLng } from "@/lib/geo";
import { classifyHeatIndex } from "@/lib/calibration";
import { THERMAL_ID, airZone, nearestStreet, type RouteCard } from "@/lib/insights";
import { cumulative, pointAt, repeatLaps, turnCues } from "@/lib/navigation";
import type { ProcessedPoint } from "@/lib/types";

/** Demo playback runs at 10x the chosen pace so a full route can be checked indoors. */
const DEMO_SPEEDUP = 10;
const MAX_ACCURACY_M = 30;

type Gps = "mencari" | "aktif" | "ditolak" | "tidak tersedia";
const GPS_LABEL: Record<Gps, string> = {
  mencari: "Mencari GPS…",
  aktif: "GPS Aktif",
  ditolak: "Izin lokasi ditolak",
  "tidak tersedia": "GPS tidak tersedia",
};
const CUE_ICON = { kiri: "turn_left", kanan: "turn_right", "putar balik": "u_turn_left" } as const;

function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default function RunView({ card, pace, points, onExit }: { card: RouteCard; pace: number; points: ProcessedPoint[]; onExit: () => void }) {
  const path = useMemo(() => repeatLaps(card.candidate.path, card.candidate.metrics.laps), [card]);
  const cum = useMemo(() => cumulative(path), [path]);
  const cues = useMemo(() => turnCues(path, cum), [path, cum]);
  const total = cum[cum.length - 1];

  const [mode, setMode] = useState<"gps" | "demo">(() => ("geolocation" in navigator ? "gps" : "demo"));
  const [running, setRunning] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [dist, setDist] = useState(0);
  const [gpsPos, setGpsPos] = useState<LatLng | null>(null);
  const [trail, setTrail] = useState<LatLng[]>([]);
  const [gps, setGps] = useState<Gps>("mencari");
  const last = useRef<LatLng | null>(null);
  const runningRef = useRef(running);
  runningRef.current = running;
  const finished = dist >= total;

  // Clock, plus movement along the route in demo mode.
  useEffect(() => {
    if (!running || finished) return;
    let prev = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = now - prev;
      prev = now;
      const k = mode === "demo" ? DEMO_SPEEDUP : 1;
      setElapsed((e) => e + dt * k);
      if (mode === "demo") setDist((d) => Math.min(total, d + (1000 / (pace * 60)) * (dt / 1000) * k));
    }, 250);
    return () => clearInterval(id);
  }, [running, finished, mode, pace, total]);

  useEffect(() => {
    if (mode !== "gps") return;
    if (!("geolocation" in navigator)) {
      setGps("tidak tersedia");
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (e) => {
        const p: LatLng = [e.coords.latitude, e.coords.longitude];
        setGps("aktif");
        setGpsPos(p);
        if (!runningRef.current || e.coords.accuracy > MAX_ACCURACY_M) return;
        const prev = last.current;
        if (!prev) {
          last.current = p;
          setTrail([p]);
          return;
        }
        const d = haversineM(prev, p);
        if (d < 3) return; // jitter while standing still: wait until the runner moves
        last.current = p;
        if (d > 100) return; // GPS jump: re-anchor without counting distance
        setDist((x) => x + d);
        setTrail((t) => [...t, p]);
      },
      (err) => setGps(err.code === err.PERMISSION_DENIED ? "ditolak" : "tidak tersedia"),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [mode]);

  const switchMode = () => {
    setMode((m) => (m === "gps" ? "demo" : "gps"));
    setElapsed(0);
    setDist(0);
    setTrail([]);
    setGpsPos(null);
    last.current = null;
    setRunning(true);
  };

  const pos = mode === "demo" ? pointAt(path, cum, dist) : gpsPos;
  const done = useMemo(
    () => (mode === "demo" ? [...path.filter((_, i) => cum[i] <= dist), pointAt(path, cum, dist)] : trail),
    [mode, path, cum, dist, trail],
  );
  const zone = airZone(pos ?? path[0], points);
  const temp = zone.point?.tempC ?? null;
  const heatTone = zone.point ? THERMAL_ID[classifyHeatIndex(zone.point.heatIndexC)].tone : "fresh";
  const progress = Math.min(1, dist / total);
  const cue = cues.find((c) => c.atM > dist + 5);
  const street = cue ? nearestStreet(pointAt(path, cum, cue.atM + 30))?.name : null;

  let cueIcon = "flag";
  let cueText: string;
  if (finished) cueText = "Target tercapai! Tekan Selesai untuk mengakhiri.";
  else if (mode === "gps" && gps !== "aktif") cueText = gps === "mencari" ? "Menunggu sinyal GPS…" : "Lokasi tidak tersedia. Aktifkan Mode Demo untuk mencoba.";
  else if (cue) {
    cueIcon = CUE_ICON[cue.dir];
    const m = Math.max(10, Math.round((cue.atM - dist) / 10) * 10);
    cueText = `${m} m lagi ${cue.dir === "putar balik" ? "putar balik" : `belok ${cue.dir}`}${street ? ` menuju ${street}` : ""}`;
  } else cueText = `${Math.max(10, Math.round((total - dist) / 10) * 10)} m lagi menuju Finish`;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-dark-background text-dark-on-background">
      <main className="flex min-h-0 flex-1 flex-col gap-card-gap p-page-margin pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-gutter-sm">
          <span role="status" className={`inline-flex items-center gap-gutter-sm rounded-full px-card-gap py-gutter-sm text-label-sm ${TONE[zone.tone].badge}`}>
            <span className={`h-2.5 w-2.5 rounded-full ${TONE[zone.tone].dot}`} aria-hidden="true" />
            {zone.label}
          </span>
          <button
            type="button"
            aria-pressed={mode === "demo"}
            onClick={switchMode}
            className={`inline-flex min-h-8 shrink-0 items-center gap-gutter-xs rounded-full px-card-gap text-label-sm ${
              mode === "demo" ? "bg-dark-primary text-dark-on-primary" : "bg-dark-surface-variant text-dark-on-surface-variant"
            }`}
          >
            <Icon name={mode === "demo" ? "play_arrow" : "sensors"} className="text-[18px]" />
            {mode === "demo" ? "Mode Demo" : GPS_LABEL[gps]}
          </button>
        </div>

        <section className="relative isolate min-h-52 flex-1 overflow-hidden rounded-lg border border-dark-surface-variant bg-dark-surface" aria-label="Navigasi lari aktif">
          <LazyMap theme="dark" route={path} routeStyle="remaining" done={done} user={pos} padTopLeft={[16, 16]} padBottomRight={[16, 72]} />
          <div className="absolute inset-x-card-gap bottom-card-gap z-[500] flex items-center gap-gutter-sm rounded-md bg-dark-surface-variant px-card-gap py-gutter-sm shadow-md">
            <Icon name={cueIcon} className="text-dark-primary" />
            <span className="text-label-sm text-dark-on-surface tabular-nums">{cueText}</span>
          </div>
        </section>

        <section className="flex flex-col gap-card-gap rounded-lg border border-dark-surface-variant bg-dark-surface p-page-margin">
          <div className="flex items-baseline justify-between">
            <span className="text-label-sm text-dark-on-surface-variant">Jarak Ditempuh</span>
            <span className="text-label-sm text-dark-on-surface-variant tabular-nums">Target {(total / 1000).toFixed(1)} km</span>
          </div>
          <div className="flex items-baseline gap-gutter-sm">
            <span className="text-display-score text-dark-on-surface tabular-nums">{(dist / 1000).toFixed(2)}</span>
            <span className="text-headline-lg text-dark-on-surface-variant">km</span>
          </div>
          <div
            role="progressbar"
            aria-label="Progres jarak"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="h-3 w-full overflow-hidden rounded-full bg-dark-surface-variant"
          >
            <div className="h-full rounded-full bg-dark-fresh transition-[width] duration-250" style={{ width: `${progress * 100}%` }} />
          </div>
          <dl className="grid grid-cols-3 gap-gutter-sm border-t border-dark-surface-variant pt-gutter-sm">
            <div>
              <dt className="text-caption text-dark-on-surface-variant">Waktu</dt>
              <dd className="text-title-md text-dark-on-surface tabular-nums">{clock(elapsed)}</dd>
            </div>
            <div>
              <dt className="text-caption text-dark-on-surface-variant">Pace</dt>
              <dd className="text-title-md text-dark-on-surface tabular-nums">
                {dist >= 50 ? fmtPace(elapsed / 60_000 / (dist / 1000)) : "–:– /km"}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-dark-on-surface-variant">Suhu</dt>
              <dd className={`text-title-md tabular-nums ${{ fresh: "text-dark-fresh", caution: "text-caution", warning: "text-warning" }[heatTone]}`}>
                {temp !== null ? `${Math.round(temp)}°C` : "–"}
              </dd>
            </div>
          </dl>
        </section>

        <div className="grid grid-cols-2 gap-card-gap">
          <button
            type="button"
            onClick={() => {
              last.current = null; // re-anchor GPS after a pause so the walk back is not counted
              setRunning((r) => !r);
            }}
            disabled={finished}
            className="inline-flex items-center justify-center gap-gutter-sm rounded-md bg-dark-surface-variant p-page-margin text-label-lg text-dark-on-surface disabled:opacity-50"
          >
            <Icon name={running ? "pause" : "play_arrow"} />
            {running ? "Jeda" : "Lanjut"}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center justify-center gap-gutter-sm rounded-md bg-primary p-page-margin text-label-lg text-on-primary"
          >
            <Icon name="flag" />
            Selesai
          </button>
        </div>
      </main>
    </div>
  );
}
