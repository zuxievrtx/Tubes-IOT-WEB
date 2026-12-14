"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import LazyMap from "./LazyMap";
import { Chip, Icon, MAP_ATTRIBUTION, Pill, ScoreBadge, TONE, primaryBtn } from "./ui";
import { HEAT_STOPS, PM_STOPS, colorFor } from "@/lib/colors";
import { fmtPace } from "@/lib/format";
import type { LatLng } from "@/lib/geo";
import type { RouteCard, Tone } from "@/lib/insights";
import type { Hotspot, ProcessedPoint } from "@/lib/types";

export type Layer = "best" | "pm25" | "heat";

const LAYERS: [Layer, string][] = [
  ["best", "Terbaik"],
  ["pm25", "Udara"],
  ["heat", "Suhu"],
];
const LEGEND = {
  pm25: { stops: PM_STOPS, lo: "Bersih", hi: "Polusi" },
  heat: { stops: HEAT_STOPS, lo: "Sejuk", hi: "Panas" },
};
const PEEK_PX = 120;
const DRAG_PX = 60;

interface Props {
  cards: RouteCard[];
  selected: RouteCard | null;
  points: ProcessedPoint[];
  hotspots: Hotspot[];
  status: { label: string; tone: Tone };
  targetKm: number;
  onTargetKm: (km: number) => void;
  pace: number;
  onPace: (v: number) => void;
  layer: Layer;
  onLayer: (l: Layer) => void;
  onCompare: () => void;
  onDetail: (id: string) => void;
  onStart: (id: string) => void;
}

export default function ExploreView(p: Props) {
  const card = p.selected;
  const [sheet, setSheet] = useState<"peek" | "half">("half");
  const [drag, setDrag] = useState<number | null>(null);
  const [height, setHeight] = useState(440);
  const [locateKey, setLocateKey] = useState(0);
  const [locateError, setLocateError] = useState(false);
  const startY = useRef<number | null>(null);
  const sheetRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const segments = useMemo(() => {
    if (p.layer === "best") return [];
    const out = [];
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1];
      const b = p.points[i];
      if (a.traceId !== b.traceId) continue;
      const v = p.layer === "pm25" ? (a.pm25Cal + b.pm25Cal) / 2 : (a.heatIndexC + b.heatIndexC) / 2;
      out.push({ key: b.key, positions: [[a.lat, a.lng], [b.lat, b.lng]] as LatLng[], color: colorFor(p.layer, v) });
    }
    return out;
  }, [p.points, p.layer]);

  const rest = sheet === "half" ? 0 : height - PEEK_PX;
  const offset = Math.max(-DRAG_PX, Math.min(height - PEEK_PX, rest + (drag ?? 0)));
  const visible = sheet === "half" ? height : PEEK_PX;

  const onDown = (e: PointerEvent) => {
    startY.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (startY.current !== null) setDrag(e.clientY - startY.current);
  };
  const onUp = () => {
    const d = drag ?? 0;
    startY.current = null;
    setDrag(null);
    if (Math.abs(d) < 6) setSheet(sheet === "half" ? "peek" : "half");
    else if (d < -DRAG_PX) {
      if (sheet === "peek") setSheet("half");
      else p.onCompare();
    } else if (d > DRAG_PX) setSheet("peek");
  };

  const adviceTone: Tone = card?.avoid ? "warning" : card?.heat.tone === "fresh" ? "fresh" : "caution";

  return (
    <div className="relative min-h-0 flex-1 isolate overflow-hidden">
      <div className="absolute inset-0 z-0">
        <LazyMap
          theme="light"
          route={card?.candidate.path}
          routeStyle={p.layer === "best" ? "gradient" : "outline"}
          segments={segments}
          hotspots={p.hotspots.map((h) => ({ key: h.cellId, center: h.center }))}
          hotspotLabel="Hindari area ini: Polusi kendaraan tinggi"
          padTopLeft={[24, 150]}
          padBottomRight={[24, visible + 16]}
          locateKey={locateKey}
          onLocateError={() => setLocateError(true)}
        />
      </div>

      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-gutter-sm p-page-margin">
        <div className="pointer-events-auto flex items-center justify-between gap-gutter-xs rounded-lg border border-outline-variant bg-light-surface p-card-gap shadow-md">
          <div className="flex min-w-0 items-center gap-gutter-xs">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-on-primary">
              <Icon name="directions_run" />
            </div>
            <div className="min-w-0">
              <h1 className="text-title-md whitespace-nowrap text-light-on-surface">NafasLari UNDIP</h1>
              <p className="truncate text-caption text-light-on-surface-variant">Lari Sehat Tembalang</p>
            </div>
          </div>
          <span role="status" className="shrink-0">
            <Pill tone={p.status.tone} className="whitespace-nowrap">
              {p.status.label}
            </Pill>
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-gutter-sm">
          <div
            role="radiogroup"
            aria-label="Lapisan peta"
            className="inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant bg-light-surface p-gutter-xs shadow-sm"
          >
            {LAYERS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={p.layer === id}
                onClick={() => p.onLayer(id)}
                className={`min-h-8 rounded-full px-card-gap text-label-sm whitespace-nowrap transition-colors duration-120 ${
                  p.layer === id ? "bg-primary text-on-primary" : "text-light-on-surface-variant hover:bg-light-surface-variant"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {p.layer !== "best" && <Legend {...LEGEND[p.layer]} />}
        </div>
      </header>

      <section
        ref={sheetRef}
        aria-label="Rekomendasi rute"
        style={{ transform: `translateY(${offset}px)` }}
        className={`absolute inset-x-0 bottom-0 z-20 flex flex-col gap-card-gap rounded-t-xl border-t border-outline-variant bg-light-surface px-page-margin pb-page-margin shadow-[0_-8px_24px_rgb(15_23_42/0.12)] ${
          drag === null ? "transition-transform duration-250 ease-sheet" : ""
        }`}
      >
        <button
          type="button"
          aria-label={sheet === "half" ? "Perkecil panel rute" : "Perbesar panel rute"}
          aria-expanded={sheet === "half"}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => {
            startY.current = null;
            setDrag(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") (sheet === "peek" ? setSheet("half") : p.onCompare());
            if (e.key === "ArrowDown") setSheet("peek");
          }}
          onClick={(e) => e.detail === 0 && setSheet(sheet === "half" ? "peek" : "half")}
          className="-mx-page-margin flex touch-none cursor-grab justify-center pt-gutter-sm pb-gutter-xs active:cursor-grabbing"
        >
          <span className="h-1 w-10 rounded-full bg-outline" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-label="Pusatkan lokasi saya"
          onClick={() => {
            setLocateError(false);
            setLocateKey((k) => k + 1);
          }}
          className="absolute -top-14 right-page-margin inline-flex h-10 w-10 items-center justify-center rounded-full border border-outline-variant bg-light-surface text-light-on-surface shadow-md hover:bg-light-surface-variant"
        >
          <Icon name="my_location" />
        </button>
        {locateError && (
          <p role="alert" className="absolute -top-14 right-[64px] max-w-[220px] rounded-md bg-light-on-surface px-card-gap py-gutter-xs text-caption text-light-surface">
            Lokasi tidak tersedia. Izinkan akses lokasi di browser.
          </p>
        )}

        <div className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm" role="group" aria-label="Pilih jarak lari">
              {[3, 5, 10].map((km) => (
                <Chip key={km} selected={p.targetKm === km} onClick={() => p.onTargetKm(km)}>
                  {km} km
                </Chip>
              ))}
            </div>
            <label htmlFor="pace" className="text-label-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
              Pace <strong className="text-light-on-surface">{fmtPace(p.pace).replace(" /km", "")}</strong> /km
            </label>
          </div>
          <input
            id="pace"
            type="range"
            min={4}
            max={9}
            step={0.25}
            value={p.pace}
            aria-valuetext={`${fmtPace(p.pace)}`}
            onChange={(e) => p.onPace(Number(e.target.value))}
            className="w-full cursor-pointer accent-primary"
          />
        </div>

        {card ? (
          <article className="relative flex flex-col gap-card-gap rounded-lg border border-outline-variant bg-light-surface p-page-margin">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="flex min-w-0 flex-col gap-gutter-xs">
                <span className="text-label-sm text-primary">{card.area}</span>
                <h2 className="text-title-md text-balance text-light-on-surface">
                  <button type="button" onClick={() => p.onDetail(card.id)} className="text-left after:absolute after:inset-0 after:rounded-lg">
                    {card.name}
                  </button>
                </h2>
              </div>
              <ScoreBadge score={card.score} tone={card.tag.tone} big />
            </header>
            <div className="grid grid-cols-3 gap-gutter-sm border-y border-outline-variant py-gutter-sm">
              <span className="flex items-center gap-gutter-xs text-label-sm text-light-on-surface tabular-nums">
                <Icon name="straighten" className="text-primary" />
                {card.km.toFixed(1)} km
              </span>
              <span className="flex items-center gap-gutter-xs text-label-sm text-light-on-surface tabular-nums">
                <Icon name="schedule" className="text-primary" />
                {card.minutes} mnt
              </span>
              <span className={`flex items-center gap-gutter-xs text-label-sm ${TONE[card.air.tone].text}`}>
                <Icon name="air" className={card.air.tone === "fresh" ? "text-fresh" : card.air.tone === "caution" ? "text-caution" : "text-warning"} />
                {card.air.label}
              </span>
            </div>
            <div className={`flex items-start gap-gutter-sm rounded-md p-card-gap ${TONE[adviceTone].badge}`}>
              <Icon name={card.avoid ? "warning" : "lightbulb"} className={adviceTone === "fresh" ? "text-fresh" : adviceTone === "caution" ? "text-caution" : "text-warning"} />
              <p className="text-body-md text-pretty">{card.advice}</p>
            </div>
            <button type="button" onClick={() => p.onStart(card.id)} className={`relative z-10 ${primaryBtn}`}>
              Pilih &amp; Mulai Rute
            </button>
          </article>
        ) : (
          <p className="text-body-md text-light-on-surface-variant">Belum ada data rute untuk jarak ini.</p>
        )}

        <button
          type="button"
          onClick={p.onCompare}
          className="inline-flex items-center justify-center gap-gutter-xs py-gutter-xs text-label-lg text-primary hover:underline"
        >
          Bandingkan Semua Rute
          <Icon name="chevron_right" />
        </button>
        <p className="-mt-gutter-sm text-center text-caption text-light-on-surface-variant">{MAP_ATTRIBUTION}</p>
      </section>
    </div>
  );
}

function Legend({ stops, lo, hi }: { stops: [number, string][]; lo: string; hi: string }) {
  const min = stops[0][0];
  const max = stops[stops.length - 1][0];
  const gradient = stops.map(([v, c]) => `${c} ${((v - min) / (max - min)) * 100}%`).join(", ");
  return (
    <div className="flex items-center gap-gutter-xs rounded-full border border-outline-variant bg-light-surface px-gutter-sm py-gutter-xs text-caption text-light-on-surface-variant shadow-sm">
      {lo}
      <span className="h-2 w-12 rounded-full" style={{ background: `linear-gradient(to right, ${gradient})` }} aria-hidden="true" />
      {hi}
    </div>
  );
}
