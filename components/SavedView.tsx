"use client";

import { Icon, TONE } from "./ui";
import type { Tone } from "@/lib/insights";

export interface SavedRoute {
  id: string;
  name: string;
  area: string;
  targetKm: number;
  pace: number;
  km: number;
  score: number;
  tone: Tone;
  savedAt: number;
}

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });

export default function SavedView({ saved, onOpen, onRemove }: { saved: SavedRoute[]; onOpen: (s: SavedRoute) => void; onRemove: (id: string) => void }) {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-card-gap overflow-y-auto [&>*]:shrink-0 p-page-margin">
      <header>
        <h1 className="text-headline-lg text-light-on-surface">Rute Tersimpan</h1>
        <p className="text-body-md text-light-on-surface-variant">Tersimpan di perangkat ini, bisa dibuka tanpa sinyal.</p>
      </header>
      {saved.length === 0 ? (
        <div className="flex flex-col items-center gap-gutter-sm rounded-lg border border-dashed border-outline bg-light-surface p-gutter-xl text-center">
          <Icon name="bookmark" className="text-[32px] text-light-on-surface-variant" />
          <p className="text-title-md text-light-on-surface">Belum ada rute tersimpan</p>
          <p className="text-body-md text-light-on-surface-variant">Tekan ikon bookmark di halaman Detail Kesehatan Rute untuk menyimpannya di sini.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-card-gap">
          {saved.map((s) => (
            <li key={s.id} className="flex items-center gap-gutter-sm rounded-lg border border-outline-variant bg-light-surface p-card-gap">
              <button type="button" onClick={() => onOpen(s)} className="flex min-w-0 flex-1 items-center gap-card-gap text-left">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-title-md tabular-nums ${TONE[s.tone].badge}`}>{s.score}</span>
                <span className="min-w-0">
                  <span className="block truncate text-title-md text-light-on-surface">{s.name}</span>
                  <span className="block text-caption text-light-on-surface-variant tabular-nums">
                    {s.km.toFixed(1)} km • {s.area} • {dateFmt.format(s.savedAt)}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Hapus ${s.name}`}
                onClick={() => onRemove(s.id)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-light-on-surface-variant hover:bg-light-surface-variant"
              >
                <Icon name="delete" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
