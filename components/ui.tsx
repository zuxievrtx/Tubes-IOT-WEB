import type { ReactNode } from "react";
import type { Tone } from "@/lib/insights";

export function Icon({ name, fill, className = "" }: { name: string; fill?: boolean; className?: string }) {
  return (
    <span aria-hidden="true" className={`icon ${fill ? "icon-fill" : ""} ${className}`}>
      {name}
    </span>
  );
}

export const TONE: Record<Tone, { badge: string; dot: string; bar: string; text: string }> = {
  fresh: { badge: "bg-fresh-container text-on-fresh-container", dot: "bg-fresh", bar: "bg-fresh", text: "text-on-fresh-container" },
  caution: {
    badge: "bg-caution-container text-on-caution-container",
    dot: "bg-caution",
    bar: "bg-caution",
    text: "text-on-caution-container",
  },
  warning: {
    badge: "bg-warning-container text-on-warning-container",
    dot: "bg-warning",
    bar: "bg-warning",
    text: "text-on-warning-container",
  },
};

export function Pill({ tone, children, className = "" }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs text-caption tabular-nums ${TONE[tone].badge} ${className}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${TONE[tone].dot}`} aria-hidden="true" />
      {children}
    </span>
  );
}

export function ScoreBadge({ score, tone, label = "Skor /100", big }: { score: number; tone: Tone; label?: string; big?: boolean }) {
  return (
    <div className={`flex shrink-0 flex-col items-center rounded-md px-card-gap py-gutter-xs ${TONE[tone].badge}`}>
      <span className={`tabular-nums ${big ? "text-display-score-mobile" : "text-headline-lg"}`}>{score}</span>
      <span className="text-caption">{label}</span>
    </div>
  );
}

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-8 rounded-full px-card-gap py-gutter-xs text-label-sm whitespace-nowrap tabular-nums transition-colors duration-120 ease-out ${
        selected
          ? "bg-primary text-on-primary shadow-sm"
          : "border border-outline-variant bg-light-surface-variant text-light-on-surface-variant hover:bg-outline-variant"
      }`}
    >
      {children}
    </button>
  );
}

export function IconButton({ label, icon, onClick, fill }: { label: string; icon: string; onClick: () => void; fill?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-outline-variant bg-light-surface text-light-on-surface shadow-sm hover:bg-light-surface-variant"
    >
      <Icon name={icon} fill={fill} />
    </button>
  );
}

export const primaryBtn =
  "inline-flex w-full items-center justify-center gap-gutter-sm rounded-md bg-primary px-page-margin py-card-gap text-label-lg text-on-primary transition-transform duration-120 hover:opacity-95 active:scale-[0.99]";
export const secondaryBtn =
  "inline-flex w-full items-center justify-center gap-gutter-sm rounded-md border border-outline-variant bg-light-surface-variant px-page-margin py-card-gap text-label-lg text-light-on-surface hover:bg-outline-variant";

export const MAP_ATTRIBUTION = "Peta © OpenStreetMap contributors";
