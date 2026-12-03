/**
 * Upstream data pins and the generated same-origin snapshot filenames.
 *
 * The pinned URLs are build-time inputs; LIVE_CANIUSE_URL is only for the
 * weekly drift guard. Runtime code reads only the snapshot URLs, which are
 * generated from the pinned upstream data by scripts/generate-data-snapshots.ts.
 *
 * Snapshot filenames carry the pin identity and cache versions, and are served
 * immutable. Change a pin or the pruning format and the filename must move; the
 * generator also refuses to overwrite an existing filename with different bytes.
 */

// caniuse is pinned to an immutable commit. Bump this together with the
// snapshot cache version when refreshing data; the weekly live-data test uses
// LIVE_CANIUSE_URL instead.
export const CANIUSE_PIN = '6ddd8b7612fd59b60fdf8db06f7d49967512c3b0'

export const CANIUSE_URL
  = `https://raw.githubusercontent.com/Fyrd/caniuse/${CANIUSE_PIN}/fulldata-json/data-2.0.json`

// Mutable branch used only by the RUN_INTEGRATION live-data guard.
export const LIVE_CANIUSE_URL
  = 'https://raw.githubusercontent.com/Fyrd/caniuse/refs/heads/main/fulldata-json/data-2.0.json'

export const MDN_BCD_VERSION = '8.1.12'

export const MDN_BCD_URL
  = `https://cdn.jsdelivr.net/npm/@mdn/browser-compat-data@${MDN_BCD_VERSION}/data.json`

// Cache-version dates for each pinned input. Bump with the pin on refresh.
export const CACHE_VERSION = '2026-12-03'
export const MDN_BCD_CACHE_VERSION = '2026-12-03'

// Bump when the pruning shape changes (new fields kept, different keys, etc.).
export const SNAPSHOT_FORMAT_VERSION = 1

const CANIUSE_PIN_SHORT = CANIUSE_PIN.slice(0, 8)

export const CANIUSE_SNAPSHOT_URL
  = `/data/caniuse-v${SNAPSHOT_FORMAT_VERSION}-${CACHE_VERSION}-${CANIUSE_PIN_SHORT}.json`

export const MDN_BCD_SNAPSHOT_URL
  = `/data/mdn-bcd-v${SNAPSHOT_FORMAT_VERSION}-${MDN_BCD_CACHE_VERSION}-${MDN_BCD_VERSION}.json`

/**
 * Features that are universally supported but absent from caniuse data-2.0.json.
 * Handled in code before any data lookup, so the snapshot pruner exempts them
 * from the "must resolve upstream" check.
 */
export const UNIVERSALLY_SUPPORTED_FEATURES: readonly string[] = [
  'web-app-manifest'
]
