"use client";

import { useState } from "react";
import { Chip, IconButton, Pill, ScoreBadge, TONE, primaryBtn, secondaryBtn } from "./ui";
import type { RouteCard, Tone } from "@/lib/insights";

type Sort = "score" | "air" | "heat";
const SORTS: [Sort, string][] = [
  ["score", "Skor Tertinggi"],
  ["air", "Udara Terbersih"],
  ["heat", "Suhu Tersejuk"],
];
const by: Record<Sort, (a: RouteCard, b: RouteCard) => number> = {
  score: (a, b) => b.score - a.score,
  air: (a, b) => a.candidate.metrics.meanPm25 - b.candidate.metrics.meanPm25,
  heat: (a, b) => a.candidate.metrics.meanHeatIndex - b.candidate.metrics.meanHeatIndex,
};

interface Props {
  cards: RouteCard[];
  targetKm: number;
  status: { tone: Tone };
  onBack: () => void;
  onDetail: (id: string) => void;
  onStart: (id: string) => void;
}

export default function CompareView({ cards, targetKm, status, onBack, onDetail, onStart }: Props) {
  const [sort, setSort] = useState<Sort>("score");
  const sorted = [...cards].sort(by[sort]);
  const top = sorted.find((c) => !c.avoid);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-light-surface-variant">
      <header className="flex h-20 shrink-0 items-center justify-between px-page-margin">
        <IconButton label="Kembali ke peta" icon="arrow_back" onClick={onBack} />
        <span className="inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant bg-light-surface px-card-gap py-gutter-xs text-label-sm text-light-on-surface tabular-nums shadow-sm">
          <span className={`h-2 w-2 rounded-full ${TONE[status.tone].dot}`} aria-hidden="true" />
          Target {targetKm.toFixed(1)} km • Tembalang
        </span>
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-card-gap overflow-y-auto [&>*]:shrink-0 rounded-t-xl border-t border-outline-variant bg-light-surface px-page-margin pt-gutter-sm pb-page-margin shadow-lg">
        <div className="flex justify-center py-gutter-xs">
          <span className="h-1 w-10 rounded-full bg-outline" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-headline-lg text-light-on-surface">Bandingkan Rute</h1>
          <p className="text-body-md text-light-on-surface-variant">{cards.length} pilihan jalur lari di sekitar UNDIP</p>
        </div>
        <div role="group" aria-label="Urutkan rute" className="-mx-page-margin flex gap-gutter-sm overflow-x-auto px-page-margin pb-gutter-xs">
          {SORTS.map(([id, label]) => (
            <Chip key={id} selected={sort === id} onClick={() => setSort(id)}>
              {label}
            </Chip>
          ))}
        </div>

        <ul className="flex flex-col gap-card-gap">
          {sorted.map((c) => {
            const highlight = c === top;
            return (
              <li key={c.id}>
                <article
                  className={`relative flex flex-col gap-card-gap rounded-lg p-page-margin transition-shadow hover:shadow-md ${
                    highlight
                      ? "border-2 border-primary bg-light-surface shadow-sm"
                      : c.avoid
                        ? "border border-outline-variant bg-light-background"
                        : "border border-outline-variant bg-light-surface"
                  }`}
                >
                  <header className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex min-w-0 flex-col gap-gutter-xs">
                      <Pill tone={c.tag.tone} className="self-start">
                        Rute {c.letter} • {c.tag.label}
                      </Pill>
                      <h2 className="text-title-md text-light-on-surface">
                        <button
                          type="button"
                          onClick={() => onDetail(c.id)}
                          aria-label={`${c.name}, lihat detail kesehatan rute`}
                          className="text-left after:absolute after:inset-0 after:rounded-lg"
                        >
                          {c.name}
                        </button>
                      </h2>
                    </div>
                    <ScoreBadge score={c.score} tone={c.tag.tone} label="/ 100" />
                  </header>
                  <p className="text-label-sm text-light-on-surface-variant tabular-nums">{c.summary}</p>
                  <p className={`text-body-md text-pretty ${c.avoid ? "text-on-warning-container" : "text-light-on-surface-variant"}`}>
                    {c.description}
                  </p>
                  {!c.avoid && (
                    <button
                      type="button"
                      onClick={() => (highlight ? onStart(c.id) : onDetail(c.id))}
                      className={`relative z-10 ${highlight ? primaryBtn : secondaryBtn}`}
                    >
                      {highlight ? `Pilih & Mulai Rute ${c.letter}` : `Lihat Detail Rute ${c.letter}`}
                    </button>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
