"use client";

import { useMemo } from "react";
import LazyMap from "./LazyMap";
import { Icon, IconButton, MAP_ATTRIBUTION, ScoreBadge, TONE, primaryBtn } from "./ui";
import type { Bar, RouteCard } from "@/lib/insights";
import type { Hotspot, ProcessedPoint } from "@/lib/types";

interface Props {
  card: RouteCard;
  points: ProcessedPoint[];
  hotspots: Hotspot[];
  saved: boolean;
  onToggleSave: () => void;
  onBack: () => void;
  onStart: () => void;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);

export default function DetailView({ card, points, hotspots, saved, onToggleSave, onBack, onStart }: Props) {
  const raw = useMemo(() => {
    const cells = new Set(card.candidate.cells);
    const pts = points.filter((p) => p.cellId && cells.has(p.cellId));
    return {
      n: pts.length,
      cal: mean(pts.map((p) => p.pm25Cal)),
      calMax: Math.max(...pts.map((p) => p.pm25Cal)),
      raw: mean(pts.map((p) => p.pm25Raw)),
      device: mean(pts.map((p) => p.pm25Device)),
      hi: mean(pts.map((p) => p.heatIndexC)),
      rh: mean(pts.map((p) => p.rhPct)),
      temp: mean(pts.flatMap((p) => (p.tempC === null ? [] : [p.tempC]))),
    };
  }, [card, points]);

  const cells = useMemo(() => new Set(card.candidate.cells), [card]);
  const onRoute = hotspots.filter((h) => cells.has(h.cellId));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center justify-between gap-gutter-sm border-b border-outline-variant bg-light-surface px-page-margin py-card-gap">
        <IconButton label="Kembali" icon="arrow_back" onClick={onBack} />
        <h1 className="text-title-md text-light-on-surface">Detail Kesehatan Rute</h1>
        <IconButton label={saved ? "Hapus dari tersimpan" : "Simpan rute"} icon="bookmark" fill={saved} onClick={onToggleSave} />
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-card-gap overflow-y-auto [&>*]:shrink-0 p-page-margin">
        <section className="flex flex-col gap-card-gap rounded-lg border border-outline-variant bg-light-surface p-page-margin">
          <div className="relative isolate h-28 overflow-hidden rounded-md bg-light-surface-variant">
            <LazyMap
              theme="light"
              route={card.candidate.path}
              hotspots={onRoute.map((h) => ({ key: h.cellId, center: h.center }))}
              interactive={false}
              padTopLeft={[16, 16]}
              padBottomRight={[16, 16]}
            />
            <span className="absolute right-gutter-xs bottom-gutter-xs z-[500] rounded-sm bg-light-surface/85 px-gutter-xs text-[9px] text-light-on-surface-variant">
              {MAP_ATTRIBUTION}
            </span>
          </div>
          <div className="flex items-start justify-between gap-gutter-sm">
            <div className="flex min-w-0 flex-col gap-gutter-xs">
              <span className="text-label-sm text-primary">{card.area}</span>
              <h2 className="text-headline-lg text-balance text-light-on-surface">{card.name}</h2>
              <p className="text-label-sm text-light-on-surface-variant tabular-nums">
                {card.km.toFixed(1)} km • Estimasi {card.minutes} mnt
                {card.candidate.metrics.laps > 1 ? ` • ${card.candidate.metrics.laps} putaran` : ""}
              </p>
            </div>
            <ScoreBadge score={card.score} tone={card.tag.tone} big />
          </div>
          {card.avoid && (
            <p className="flex items-start gap-gutter-sm rounded-md bg-warning-container p-card-gap text-body-md text-on-warning-container">
              <Icon name="warning" className="text-warning" />
              Rute ini tidak disarankan: {card.description.charAt(0).toLowerCase() + card.description.slice(1)}
            </p>
          )}
        </section>

        <section className="flex flex-col gap-page-margin rounded-lg border border-outline-variant bg-light-surface p-page-margin">
          <h3 className="text-title-md text-light-on-surface">Kondisi Lingkungan Rute</h3>
          <Meter title="Kebersihan Udara" bar={card.air} />
          <Meter title="Kenyamanan Suhu" bar={card.heat} />
          <Meter title="Kepadatan Lalu Lintas" bar={card.traffic} hint="Perkiraan dari jalan raya yang dilewati." />
        </section>

        <section className="flex items-start gap-card-gap rounded-lg bg-primary-container p-page-margin text-on-primary-container">
          <Icon name="water_drop" className="text-primary" />
          <div className="flex flex-col gap-gutter-xs">
            <h3 className="text-title-md tabular-nums">
              {card.bestTime ? `Waktu terbaik lari di rute ini: ${card.bestTime}` : "Lari saat pagi hari lebih sejuk"}
            </h3>
            <p className="text-body-md text-pretty">
              Siapkan minimal {card.hydrationMl} ml air minum sebelum mulai berlari agar tetap terhidrasi.
              {card.bestTime ? " Jam ini sesuai waktu pengukuran sensor di jalur ini." : ""}
            </p>
          </div>
        </section>

        <details className="group rounded-lg border border-outline-variant bg-light-surface p-page-margin">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-gutter-sm [&::-webkit-details-marker]:hidden">
            <span className="text-label-lg text-light-on-surface">Lihat Data Sensor Mentah (PM2.5 &amp; Heat Index)</span>
            <Icon name="expand_more" className="text-light-on-surface-variant transition-transform duration-120 group-open:rotate-180" />
          </summary>
          <dl className="mt-card-gap grid grid-cols-2 gap-card-gap border-t border-outline-variant pt-card-gap">
            <Metric k="pm2_5_calibrated" v={`${raw.cal.toFixed(1)} µg/m³`} />
            <Metric k="pm2_5_raw" v={`${raw.raw.toFixed(1)} µg/m³`} />
            <Metric k="heat_index_c" v={`${raw.hi.toFixed(1)}°C`} />
            <Metric k="rh_pct" v={`${raw.rh.toFixed(1)}%`} />
            <Metric k="pm2_5_cal_max" v={`${raw.calMax.toFixed(1)} µg/m³`} />
            <Metric k="pm2_5_device" v={`${raw.device.toFixed(1)} µg/m³`} />
            {Number.isFinite(raw.temp) && <Metric k="temp_c" v={`${raw.temp.toFixed(1)}°C`} />}
            <Metric k="samples" v={`${raw.n} titik`} />
          </dl>
          <p className="mt-card-gap text-caption text-light-on-surface-variant">
            PM2.5 dikoreksi dengan rumus US EPA (0.524 × raw − 0.0862 × RH + 5.75). Nilai device adalah koreksi bawaan sensor yang
            terlalu agresif.
          </p>
        </details>
      </main>

      <footer className="shrink-0 border-t border-outline-variant bg-light-surface p-page-margin">
        <button type="button" onClick={onStart} className={primaryBtn}>
          <Icon name="directions_run" />
          {card.avoid ? "Tetap Mulai Rute Ini" : "Pilih & Mulai Rute"}
        </button>
      </footer>
    </div>
  );
}

function Meter({ title, bar, hint }: { title: string; bar: Bar; hint?: string }) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="text-label-lg text-light-on-surface">{title}</span>
        <span className={`rounded-full px-gutter-sm py-gutter-xs text-label-sm ${TONE[bar.tone].badge}`}>{bar.label}</span>
      </div>
      <div
        role="meter"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={bar.pct}
        aria-valuetext={`${bar.label}, ${bar.pct} dari 100`}
        className="h-2.5 w-full overflow-hidden rounded-full bg-light-surface-variant"
      >
        <div className={`h-full rounded-full ${TONE[bar.tone].bar}`} style={{ width: `${bar.pct}%` }} />
      </div>
      <p className="text-caption text-balance text-light-on-surface-variant">
        {bar.note}
        {hint ? ` ${hint}` : ""}
      </p>
    </div>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-md bg-light-surface-variant p-card-gap">
      <dt className="text-caption text-light-on-surface-variant">{k}</dt>
      <dd className="font-mono text-mono-metric text-light-on-surface">{v}</dd>
    </div>
  );
}
