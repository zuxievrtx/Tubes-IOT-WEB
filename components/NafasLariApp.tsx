"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import AirView from "./AirView";
import CompareView from "./CompareView";
import DetailView from "./DetailView";
import ExploreView, { type Layer } from "./ExploreView";
import InstallBanner from "./InstallBanner";
import RunView from "./RunView";
import SavedView, { type SavedRoute } from "./SavedView";
import { Icon } from "./ui";
import { buildRouteGraph, clusterHotspots, findHotspots } from "@/lib/dataProcessor";
import { areaStatus, buildRouteCards } from "@/lib/insights";
import { recommendRoutes } from "@/lib/recommender";
import type { ProcessedDataset } from "@/lib/types";

export type View = "explore" | "compare" | "detail" | "run" | "air" | "saved";

const SAVED_KEY = "nafaslari:saved";
// shortcut: the survey only covers ~06:00 WIB, so routes are scored for that hour; use the clock once surveys span the day.
const PREFERRED_MIN = 6 * 60;

function readSaved(): SavedRoute[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((r) => typeof r?.id === "string" && typeof r?.name === "string") : [];
  } catch {
    return [];
  }
}

export default function NafasLariApp({ dataset }: { dataset: ProcessedDataset }) {
  const [view, setView] = useState<View>("explore");
  const [targetKm, setTargetKm] = useState(5);
  const [pace, setPace] = useState(6.5);
  const [layer, setLayer] = useState<Layer>("best");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedRoute[]>([]);
  const deferredPace = useDeferredValue(pace);

  const graph = useMemo(() => buildRouteGraph(dataset.points, dataset.gridOrigin, dataset.cellSizeM), [dataset]);
  const hotspots = useMemo(() => clusterHotspots(findHotspots(dataset.points, graph)), [dataset, graph]);
  const status = useMemo(() => areaStatus(dataset.points), [dataset]);
  const cards = useMemo(() => {
    const rec = recommendRoutes(dataset, { targetKm, profile: "general", preferredMin: PREFERRED_MIN, paceMinPerKm: deferredPace });
    return buildRouteCards(rec, dataset.points, deferredPace);
  }, [dataset, targetKm, deferredPace]);
  const selected = cards.find((c) => c.id === selectedId) ?? cards[0] ?? null;

  // Views live in browser history so the Android back gesture steps back inside the app.
  // No replaceState on mount: entries without Next's `__NA` marker make the App Router reload on back.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setView((e.state?.view as View) ?? "explore");
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((next: View) => {
    history.pushState({ view: next }, "");
    setView(next);
  }, []);
  const back = () => history.back();

  useEffect(() => setSaved(readSaved()), []);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  const toggleSave = () => {
    if (!selected) return;
    const next = saved.some((s) => s.id === selected.id)
      ? saved.filter((s) => s.id !== selected.id)
      : [
          {
            id: selected.id,
            name: selected.name,
            area: selected.area,
            targetKm,
            pace,
            km: selected.km,
            score: selected.score,
            tone: selected.tag.tone,
            savedAt: Date.now(),
          },
          ...saved,
        ];
    setSaved(next);
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the list still works for this session.
    }
  };

  const openDetail = (id: string) => {
    setSelectedId(id);
    go("detail");
  };
  const start = (id: string) => {
    setSelectedId(id);
    go("run");
  };

  const tab = view === "air" ? "air" : view === "saved" ? "saved" : "explore";

  return (
    <div className="min-h-dvh md:py-6">
      <div className="relative mx-auto flex h-dvh max-w-[430px] flex-col overflow-hidden bg-light-background md:h-[min(932px,calc(100dvh-48px))] md:rounded-[32px] md:shadow-2xl md:ring-1 md:ring-slate-900/10">
        <InstallBanner dark={view === "run"} />
        <div className="relative flex min-h-0 flex-1 flex-col">
          {view === "explore" && (
            <ExploreView
              cards={cards}
              selected={selected}
              points={dataset.points}
              hotspots={hotspots}
              status={status}
              targetKm={targetKm}
              onTargetKm={(km) => {
                setTargetKm(km);
                setSelectedId(null);
              }}
              pace={pace}
              onPace={setPace}
              layer={layer}
              onLayer={setLayer}
              onCompare={() => go("compare")}
              onDetail={openDetail}
              onStart={start}
            />
          )}
          {view === "compare" && (
            <CompareView cards={cards} targetKm={targetKm} status={status} onBack={back} onDetail={openDetail} onStart={start} />
          )}
          {view === "detail" && selected && (
            <DetailView
              card={selected}
              points={dataset.points}
              hotspots={hotspots}
              saved={saved.some((s) => s.id === selected.id)}
              onToggleSave={toggleSave}
              onBack={back}
              onStart={() => start(selected.id)}
            />
          )}
          {view === "run" && selected && (
            <RunView card={selected} pace={pace} points={dataset.points} onExit={() => go("explore")} />
          )}
          {view === "air" && <AirView dataset={dataset} status={status} />}
          {view === "saved" && (
            <SavedView
              saved={saved}
              onOpen={(s) => {
                setTargetKm(s.targetKm);
                setPace(s.pace);
                openDetail(s.id);
              }}
              onRemove={(id) => {
                const next = saved.filter((s) => s.id !== id);
                setSaved(next);
                try {
                  localStorage.setItem(SAVED_KEY, JSON.stringify(next));
                } catch {}
              }}
            />
          )}
          {(view === "detail" || view === "run") && !selected && (
            <p className="p-page-margin text-body-md text-light-on-surface-variant">Rute tidak ditemukan. Coba pilih jarak lain.</p>
          )}
        </div>

        {view !== "run" && (
          <nav aria-label="Navigasi utama" className="border-t border-outline-variant bg-light-surface px-gutter-sm pt-gutter-sm pb-[max(8px,env(safe-area-inset-bottom))]">
            <ul className="grid grid-cols-3">
              {(
                [
                  ["explore", "explore", "Jelajah Rute"],
                  ["air", "air", "Pantau Udara"],
                  ["saved", "bookmark", "Tersimpan"],
                ] as const
              ).map(([id, icon, label]) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={tab === id ? "page" : undefined}
                    onClick={() => tab !== id && go(id)}
                    className={`flex w-full flex-col items-center justify-center gap-gutter-xs py-gutter-xs text-caption ${
                      tab === id ? "text-primary" : "text-light-on-surface-variant hover:text-light-on-surface"
                    }`}
                  >
                    <Icon name={icon} fill={tab === id} className="text-[24px]" />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
