# PWAscore

[PWAscore](https://pwascore.com/) gives popular browsers a score based on their support for [Progressive web apps](https://en.wikipedia.org/wiki/Progressive_web_app) features.

## Architecture

### Tech Stack

- **Nuxt 4** – Latest Nuxt framework
- **Vue 3** – Composition API with TypeScript
- **Nuxt UI** – Tailwind-based component library
- **Cloudflare Workers** – Edge-optimized deployment
- **CanIUse Data** – Real browser compatibility data

### Key Files

```
app/
├── components/
│   └── PWAFeatureBrowser.vue    # Main 3-column browser view
├── composables/
│   ├── useBrowserSupport.ts     # Browser support data fetching
│   └── useBrowserScore.ts       # Score calculation logic
├── data/
│   ├── pwa-features.json        # PWA features catalog
│   └── initial-compatibility.json # Generated first-paint state
├── pages/
│   └── index.vue                # Homepage
└── utils/
    └── canIUseLoader.ts         # Same-origin snapshot loader

scripts/
├── generate-data-snapshots.ts   # Build-time upstream pruner
└── generate-initial-state.ts    # First-paint state generator
```

### Browser Support System

**Data Flow:**

1. PWA features defined in `app/data/pwa-features.json`
2. CanIUse IDs and MDN BCD paths mapped to each feature
3. `pnpm run generate-data-snapshots` downloads the pinned caniuse commit and BCD release, prunes them to exactly the referenced data, and writes same-origin `public/data/*.json`; the build fails if any reference does not resolve
4. `pnpm run generate-initial-state` resolves the current-version support and MDN URLs into `app/data/initial-compatibility.json`; the table imports that state so it is prerendered and hydrated without waiting for a client fetch
5. The browser fetches the versioned snapshots only when the user picks a different browser version; `useBrowserSupport` caches them in memory
6. `useBrowserScore` calculates weighted scores

**Caching Strategy:**

- Same-origin snapshots whose filenames carry the pinned caniuse commit and BCD version, served with `Cache-Control: immutable`
- Initial compatibility state is bundled with the page for first paint and hydration
- In-memory cache for the current session
- `pnpm run update-caniuse` regenerates the snapshots, initial state, and score history; the build/dev commands run `generate-initial-state --check` and fail if the committed file is stale
- The weekly live-data workflow checks the mutable caniuse branch separately; runtime never sees it

### Scoring System

**Dual Score Approach:**

PWAscore uses two scoring systems to provide accurate, production-focused metrics:

**Primary Score (Displayed):**

- Excludes experimental features (`status.experimental === true`)
- Excludes non-standard features (`status.standard_track === false`)
- Excludes deprecated features (`status.deprecated === true`)
- Reflects production-ready PWA support
- Weighted by feature importance (core features count more)

**Full Score (Tooltip):**

- Includes all features regardless of status
- Shows complete browser PWA capabilities
- Includes both weighted and unweighted percentages

**Design Philosophy:**

The weighting system ensures scores reflect production-ready PWA capabilities rather than raw feature counts. Not all web platform capabilities are equally important for building legitimate PWA alternatives to native apps.

**Weight Tiers:**

- **3.0** — Core PWA features (Web App Manifest, Service Workers)
- **2.0** — Important features (Push Notifications, Background Sync, Add to Home Screen)
- **1.0** — Standard features (default weight)
- **0.5** — Nice-to-have/experimental features (WebXR/AR/VR, experimental APIs)

This prevents browsers from inflating scores with niche capabilities while lacking fundamentals. For example, a browser supporting AR/VR (0.5 weight) but missing Service Workers (3.0 weight) will score appropriately low, reflecting the reality that it cannot support most production PWAs.

**Example:**

```
Primary display: 85
Tooltip:
  Stable features: 85 raw
  With experimental/non-standard:
    90 weighted, 87 raw
```

**Status Indicators:**

- 🧪 Flask icon: Experimental feature
- ⚠️ Triangle icon: Non-standard feature
- ❌ X-circle icon: Deprecated feature

Status data sourced from [MDN Browser Compatibility Data](https://github.com/mdn/browser-compat-data).

### Current Browser Versions

**Derived from the newest dated MDN BCD release** in `app/utils/canIUseLoader.ts`, with CanIUse's `current_version` as a floor. Beta and preview releases are listed but never selected by default.

- Chrome / Chrome for Android: newest shipped BCD release
- Firefox / Firefox for Android: newest shipped BCD release
- Safari / Safari for iOS: newest shipped BCD release

Versions stay current through the pinned BCD/caniuse snapshots, regenerated on each data refresh.

## Features

### Expand all

Meta-click (⌘ on Mac, Windows key on Windows) on any feature group to see all sub-categories and their features. From the keyboard, Cmd/Ctrl+Enter or Cmd/Ctrl+Space on a focused group header does the same.

## Deployment

Deploys to Cloudflare Workers via Wrangler. The build fetches the pinned
upstream data and generates the snapshots first, so it needs network access:

```bash
pnpm run deploy
```

## Performance

- Bundle size: ~855 KB gzipped
- Worker startup: ~39ms
- Compatibility snapshots: ~27 KiB gzip total, same-origin
- Initial-state payload: ~4.5 KiB gzip; prerendered table HTML: ~50 KiB gzip
- Global CDN distribution via Cloudflare

## Development

```bash
# Install dependencies
pnpm install

# Start dev server (localhost:3000); generates snapshots on first run
pnpm run dev

# Regenerate the same-origin compatibility snapshots from upstream
pnpm run generate-data-snapshots

# Regenerate the first-paint state from the current snapshots
pnpm run generate-initial-state

# Refresh snapshots + initial state + score history after a data-pin bump
pnpm run update-caniuse

# Download the full caniuse payload for scripts/explore.sql only
pnpm run download-caniuse

# Type check
pnpm run typecheck

# Lint code
pnpm run lint

# Format code
pnpm run format

# Run the local SonarQube gate (requires sonar-scanner; SONAR_TOKEN from env or fnox)
pnpm run sonar:scan

# Build for production
pnpm run build

# Deploy to Cloudflare Workers
pnpm run deploy
```

The SonarQube gate is local-only (`plumbus.local:9001`); GitHub runners cannot reach it.
