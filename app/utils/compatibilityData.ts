/**
 * Upstream data pins and the generated same-origin snapshot filenames.
 *
 * The upstream URLs are build-time inputs (and the weekly live-data guard).
 * Runtime code reads only the snapshot URLs, which are generated from the
 * pinned upstream data by scripts/generate-data-snapshots.ts.
 *
 * Snapshot filenames are immutable-cacheable: change the data or the pruning
 * format and the version segment must move. The generator refuses to overwrite
 * an existing filename with different bytes.
 */

// Full upstream payloads, used by the build-time snapshot generator and the
// RUN_INTEGRATION live guard. Never fetched by the browser.
export const CANIUSE_URL
  = 'https://raw.githubusercontent.com/Fyrd/caniuse/refs/heads/main/fulldata-json/data-2.0.json'

export const MDN_BCD_URL
  = 'https://cdn.jsdelivr.net/npm/@mdn/browser-compat-data@8.1.10/data.json'

// Bump on every data refresh, together with the filename it feeds.
export const CACHE_VERSION = '2026-11-20'
export const MDN_BCD_CACHE_VERSION = '2026-11-20'

// Bump when the pruning shape changes (new fields kept, different keys, etc.).
export const SNAPSHOT_FORMAT_VERSION = 1

export const CANIUSE_SNAPSHOT_URL
  = `/data/caniuse-v${SNAPSHOT_FORMAT_VERSION}-${CACHE_VERSION}.json`

export const MDN_BCD_SNAPSHOT_URL
  = `/data/mdn-bcd-v${SNAPSHOT_FORMAT_VERSION}-${MDN_BCD_CACHE_VERSION}.json`

/**
 * Features that are universally supported but absent from caniuse data-2.0.json.
 * Handled in code before any data lookup, so the snapshot pruner exempts them
 * from the "must resolve upstream" check.
 */
export const UNIVERSALLY_SUPPORTED_FEATURES: readonly string[] = [
  'web-app-manifest'
]
