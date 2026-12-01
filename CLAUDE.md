# Briefsky

Privacy-focused Home Automation Dashboard and Weather Station built with Svelte 5, TypeScript, and Tailwind CSS. Designed for local hosting (e.g., Home Assistant `www` folder) with responsive layouts for tablets in both landscape and portrait.

## Quick Reference

```bash
npm install          # Install dependencies
npm run dev          # Dev server with HMR
npm run build        # Production bundle
npm run format       # Prettier formatting
npm run lint         # ESLint
npm run check        # svelte-check type checking
```

### Deployment to Home Assistant

```bash
npm run build
scp -r dist/* root@homeassistant.local:/config/www/briefsky/
```

Note: HA serves static files with `Cache-Control: max-age=2678400` (31 days). After deploying, users must clear browser/PWA cache. The Settings page has a "Clear Cache" button. For Cloudflare tunnel access, the service worker filename must be changed on each deploy to bust the CDN cache (e.g., `sw.js` → `sw2.js` in `index.html`).

## Tech Stack

- **Framework**: Svelte 5 (with `$state`, `$effect`, `mount` API)
- **Language**: TypeScript 5
- **Build**: Vite 6 + vite-plugin-pwa
- **Styling**: Tailwind CSS 3 + Flowbite Svelte 0.47
- **Icons**: @iconify/svelte + custom SVGs in `icons/`
- **HA Integration**: home-assistant-js-websocket (WebSocket + REST API)
- **Weather**: Open-Meteo API (free, no key) + optional Ecowitt local station fusion

## Architecture

### Component Hierarchy

```
App.svelte                    — Root: routing, theme, refresh loop, inactivity timer, PWA install prompt
├── Dashboard.svelte          — Level 1: one set of cards, two arrangements (kiosk grid / stacked column)
│   ├── Header                — Clock + date, "Home Assistant offline" chip, call / camera / settings / theme
│   ├── SwitchPill ×7         — Garage door + Gate (press-and-hold), lights, fireplace, hot water boost, car climate
│   ├── WeatherSummaryTile    — Icon + temperature + wind (no conditions text), high/low/feels in the header; rain %, garage/roof below — units grey and smaller
│   ├── Energy card           — EnergyFlowDiagram (wide) + virtual battery balance; battery node greys out as "off" when battery voltage < 40 V (isBatteryDisconnected)
│   ├── Climate card          — Room / target / hot water; pressure chip only when out of range
│   └── Tesla card            — Charge, cabin, plug status, asleep marker
├── DetailsOverlay.svelte     — Shared overlay wrapper (back bar with title, Esc / backdrop click / swipe-down to close)
└── *Details.svelte           — Level 2: full-screen overlays (15s auto-close on touch panels only; never for Settings)
    ├── WeatherDetails        — Forecast, charts, daily summaries
    ├── TeslaDetails          — Vehicle status & climate control; opening it calls homeassistant.update_entity (cloud re-poll, never wakes the car)
    ├── EnergyFlowDetails     — Energy flow diagram, today stats, virtual battery, 24h charts (SolarDetails.svelte is unused legacy)
    ├── ClimateDetails        — HVAC controls (setpoint, DHW, water pressure)
    ├── CameraDetails         — MJPEG live stream (compact overlay)
    └── SettingsDetails       — Configuration panel + Clear Cache + Install App buttons
```

### Responsive Layouts

One markup, switched by the custom `kiosk:` Tailwind screen — `(min-aspect-ratio: 5/4) and (min-width: 800px) and (min-height: 500px)`. Never name a screen `landscape`/`portrait`: Tailwind's built-in orientation variants shadow it. The same query is repeated in `src/app.postcss`.

**Kiosk** (wall tablet, desktop):
- Fixed 16x10 grid filling the viewport (`h-app` = `--app-h`, the measured `innerHeight` set in main.ts — CSS vh/dvh are unreliable on Android tablets)
- Row 1: header · Rows 2-6: Weather 8x5 + Energy 8x5 · Rows 7-9: Climate 8x3 + Tesla 8x3 · Row 10: switch pills
- **Fluid root font size**: `clamp(11px, min(1.25vw, 2vh), 32px)` — designed at 1280x800 = 16px. Everything is rem-based, so the whole UI (detail pages included) scales with the screen. **Use rem / Tailwind scale sizes, never arbitrary px** (`text-[28px]` will not scale).

**Stacked** (phones, portrait tablets, narrow windows):
- Single scrolling column, max-w-4xl: header, switch pills (2 or 4 per row), then the cards
- Root font `clamp(12.5px, 2.6vw, 18px)` only while the dashboard is showing (`html.on-dashboard`)

Only use column/row spans that exist: Tailwind ships `col-span-1..12` and `col-span-full` — `col-span-16` silently does nothing.

### Key Patterns

- **Provider Pattern** (`src/providers/`): Weather services implement `ProviderFactory` + `Provider` interfaces. `OpenMeteoProvider` is the primary implementation.
- **Dual Weather Engine**: Open-Meteo forecast + Ecowitt real-time data fetched in parallel via `Promise.all()`, with Ecowitt values overriding forecast when available.
- **Configuration Persistence** (`src/Configuration.ts`): Stored in URL query params (shareable) or LocalStorage. Only non-default values are encoded. `haUrl` defaults to `window.location.origin` when empty.
- **Home Assistant** (`src/HomeAssistant.ts`): WebSocket for real-time entity state, REST API for 24h history charts. Service workers only work over HTTPS (Cloudflare tunnel) or localhost.
- **Formatting** (`src/Formatting.ts`): Centralized display rules — temperature (adaptive decimals), wind, percentage, energy (W/kW auto-scaling), kWh amounts. All formatters handle `null`/`undefined`/`NaN` gracefully, returning `'--'`.
- **Virtual Battery** (`src/VirtualBattery.ts`): Reproduces the utility's net-metering balance (`balance = statement balance + grid export − grid import`) from HA long-term statistics (`recorder/statistics_during_period`, monthly period) on the cumulative `inverter_total_energy_import/export` meters, topped up with live meter states. Seeded via `vbSeedDate`/`vbSeedBalance` config (Settings → Home Assistant tab), updated from each utility statement. Refreshes on HA connect + every 5 min. Balance shown in the landscape Energy tile header (battery icon + integer kWh) and as a card with monthly flows in EnergyFlowDetails. Validated against the June 2026 statement: inverter meters read ~1–2% above the distribution meter (balance within ~0.5%/month).
- **HA link status** (`haStatus` store): `connecting` | `connected` | `offline`. Offline shows a header chip and dims HA-fed values; the first connect retries every 15 s. Weather and HA initialise independently.
- **Icons**: bundled at build time by `bundleIcons()` in `vite.config.ts` (scans `src/` for `'prefix:name'` literals, subsets `@iconify-json/*`). Keep icon names as string literals; a new icon set needs its `@iconify-json/<prefix>` dev dependency, otherwise it falls back to the online API.
- **PWA Install**: `beforeinstallprompt` event captured in App.svelte, deferred prompt stored on `window.__briefsky_deferred_prompt`, triggered via "Install App" button in Settings.

### Design Standards

- **Metric units only**: Celsius, m/s, kPa, mm
- **Monochrome details pages**: No functional colors (red/green/blue) in Level 2 views
- **Color scheme**: Light = `bg-gray-50` / `text-gray-800`, Dark = `bg-gray-800` / `text-gray-50`
- **Active switch pills**: Invert to opposite theme color; spinner until HA confirms the new state
- **Grid**: 16-column custom Tailwind grid, `gap-2`, `p-2`, `rounded-2xl`
- **Touch feedback**: `active:scale-[0.97]` on tiles, swipe-down-to-close on detail overlays

### Dashboard type scale (rem — scales with the fluid root)

| Element | Size |
|---------|------|
| Clock | `text-5xl` |
| Weather icon / outdoor temperature (kiosk) | `14rem` / `7rem` (`6rem` for 5-char values like `-4.2°`); wind stacked to their right |
| Weather rain / garage / roof, wind value (kiosk) | `text-6xl`, units `text-3xl` |
| Climate & Tesla values (kiosk) | `text-7xl`, units `text-4xl` |
| Energy battery node | power below the icon, SOC % + temperature above |
| Card / value labels | `text-xs` uppercase, tracked |
| Switch pills | min-height `3.5rem`, icon `1.75rem`, label `text-base` |

### File Organization

```
src/
├── Configuration.ts          — Config store, enums, persistence
├── Formatting.ts             — Display formatting rules (null-safe)
├── HomeAssistant.ts          — HA WebSocket + REST integration
├── VirtualBattery.ts         — Utility net-metering balance from HA statistics (monthly reset)
├── providers/
│   ├── Provider.ts           — Interfaces (ProviderFactory, Provider, Weather types)
│   ├── Location.ts           — Location class, geolocation
│   ├── OpenMeteoProvider.ts  — Primary weather provider
│   └── index.ts              — Provider registry
├── geocoders/                — Location geocoding (Nominatim/OSM)
├── components/
│   ├── Dashboard.svelte      — Main grid layout (dual landscape/portrait)
│   ├── DetailsOverlay.svelte — Shared overlay (click/swipe to close)
│   ├── *Details.svelte       — Full-screen detail pages
│   ├── *Tile.svelte          — Dashboard tile components
│   └── primitives/           — Reusable building blocks
│       ├── SwitchPill.svelte — Dashboard switch (inverted when on, pending spinner, optional press-and-hold)
│       ├── HourlyLineChart   — SVG chart (line + bar, multi-dataset)
│       └── Temperature, Wind, Pressure, etc. — Formatted value displays
```

## Conventions

- Line width: 160 characters (Prettier)
- Svelte 5 reactivity: `$state`, `$effect`, `$derived` — no legacy `$:` syntax
- Entity IDs are currently hardcoded in Dashboard.svelte and detail components
- Details pages must have `on:click|stopPropagation` on root element (background clicks close the overlay)
- PWA manifest and service worker generated by vite-plugin-pwa
- Build injects `window.__APP_VERSION__` and `window.__APP_COMMIT_ID__`
- Formatting functions must handle `null`/`undefined` — never call `.toFixed()` without a guard
