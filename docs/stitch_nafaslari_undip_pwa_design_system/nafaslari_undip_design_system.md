---
name: "NafasLari UNDIP — Mobile PWA Design System"
description: "A crisp, outdoor-legible light-first design system (with high-contrast dark active-run mode) for NafasLari UNDIP, translating campus air-quality and heat telemetry into human-friendly running guidance."
---

## Overview

NafasLari UNDIP is a consumer-friendly Mobile-First PWA (`390px` viewport) that transforms technical air-quality and heat-index data around the UNDIP Tembalang campus into clear, actionable running guidance. Inspired by Strava, Apple Weather, and AllTrails, the visual language pairs a clean, airy off-white canvas (`#F8FAFC`) and crisp white cards (`#FFFFFF`) with high-contrast semantic status badges so runners can read route safety at a glance in bright outdoor sunlight.

- **Brand Personality:** Encouraging, clear, locally grounded, and effortless—never clinical or alarmist.
- **Design Style:** Modern utility with soft elevation, generous `16px` rounded corners, and thumb-friendly bottom-sheet ergonomics.
- **Outdoor Legibility:** Light-mode default for map exploration and route comparison; high-contrast dark mode (`#0F172A`) reserved for Active Run / Live Navigation to reduce glare and save battery outdoors.

## Colors

The palette anchors on **Royal Blue** (`#2563EB`) for active route paths and primary actions, paired with high-contrast slate neutrals (`#F8FAFC` canvas, `#FFFFFF` cards, `#0F172A` ink). Semantic hues are strictly reserved for environmental health states—never decorative:

- **Fresh / Good (`fresh`):** Emerald Green (`#10B981`) for clean air zones and safe running scores, paired with `#ECFDF5` / `#065F46` for accessible pill badges.
- **Moderate / Caution (`caution`):** Amber Yellow (`#F59E0B`) for warm temperatures or moderate air quality, paired with `#FFFBEB` / `#92400E` for accessible badges.
- **Unhealthy / Hot Warning (`warning`):** Coral Red (`#EF4444`) for high-traffic pollution zones or heat warnings, paired with `#FEF2F2` / `#991B1B` for accessible badges.

```yaml
colors:
  primary: "#2563EB"
  on-primary: "#FFFFFF"
  primary-container: "#DBE1FF"
  on-primary-container: "#00174B"
  fresh: "#10B981"
  on-fresh: "#022C22"
  fresh-container: "#ECFDF5"
  on-fresh-container: "#065F46"
  caution: "#F59E0B"
  on-caution: "#451A03"
  caution-container: "#FFFBEB"
  on-caution-container: "#92400E"
  warning: "#EF4444"
  on-warning: "#3C0909"
  warning-container: "#FEF2F2"
  on-warning-container: "#991B1B"
  outline: "#CBD5E1"
  outline-variant: "#E2E8F0"
  light:
    background: "#F8FAFC"
    on-background: "#0F172A"
    surface: "#FFFFFF"
    on-surface: "#0F172A"
    surface-variant: "#F1F5F9"
    on-surface-variant: "#475569"
  dark:
    background: "#0B1120"
    on-background: "#F8FAFC"
    surface: "#0F172A"
    on-surface: "#F8FAFC"
    surface-variant: "#1E293B"
    on-surface-variant: "#CBD5E1"
    primary: "#60A5FA"
    on-primary: "#0F172A"
    fresh: "#34D399"
    on-fresh: "#022C22"
```

## Typography

**Plus Jakarta Sans** drives both headlines and body copy for friendly geometric clarity and strong legibility on mobile screens. **Red Hat Mono** is reserved exclusively for raw sensor telemetry inside the expandable technical drawer (`14.7 µg/m³`, `31.2°C`) and tabular run timers. All metrics, scores, distances, and timestamps use `tabular-nums`.

```yaml
typography:
  display-score:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 800
    lineHeight: 40px
    letterSpacing: -0.5px
  display-score-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 800
    lineHeight: 32px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.1px
  caption:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-metric:
    fontFamily: "Red Hat Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Mobile-first single-column layout (`390px` viewport) built on a strict `4px` base grid. Screen horizontal margins are `16px`, card-to-card vertical gaps are `12px`, and internal card padding is `16px`. Floating map controls and bottom sheets leave safe breathing room for one-handed thumb reach.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  card-gap: 12px
  page-margin: 16px
  gutter-lg: 24px
  gutter-xl: 32px
```

## Elevation & Depth

Hierarchy relies on tonal contrast (`#F8FAFC` canvas vs. `#FFFFFF` elevated cards) paired with subtle `1px` `outline-variant` (`#E2E8F0`) borders. Floating map headers, layer pills, and the draggable bottom sheet use soft, diffused ambient shadows (`shadow-lg`) to separate cleanly from the underlying Tembalang street map without heavy drop shadows.

## Shapes

Generous, friendly corner radii unify the system: `16px` (`rounded-lg`) for route cards, advice callouts, and bottom-sheet top corners; `12px` (`rounded-md`) for nested metric tiles and buttons; and `9999px` (`rounded-full`) for status pill badges, filter tabs, and distance selector chips.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and purposeful: chip selections and tab switches settle in `120ms`, while bottom-sheet state transitions (Collapsed, Half-Expanded, Full-Expanded) decelerate smoothly over `250ms`. Only `transform`, `opacity`, and color properties animate; `prefers-reduced-motion` is respected.

```yaml
motion:
  chip-toggle:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  sheet-expand:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone of Voice:** Warm, practical, and encouraging in natural **Bahasa Indonesia**—like a knowledgeable local running buddy in Tembalang. Never use raw scientific jargon (`Mean PM2.5`, `Inhaled dose`, `Out-and-back in N sector`) on primary cards; translate everything into human impact (*"Udara Segar"*, *"35% Lebih Bersih dari Jalan Arteri"*).
- **Capitalisation:** Sentence case for advice copy and tooltips; Title Case for route names and primary CTA buttons (*"Pilih & Mulai Rute"*).
- **Numbers & Units:** Use Indonesian-friendly abbreviations (`km`, `mnt`, `°C`, `WIB`) with `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Accordion** → `@components/accordion.html` — `accordion-single`, `accordion-group`
- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
