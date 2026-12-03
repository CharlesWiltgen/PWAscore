/// <reference types="node" />
/**
 * Build-time generator for the initial compatibility state used by the
 * prerendered table.
 *
 * Runs after generate-data-snapshots, resolves the current-version support for
 * every catalog feature from the same snapshots, and writes
 * app/data/initial-compatibility.json. `--check` verifies the committed file is
 * current instead of writing it.
 *
 * Run: pnpm run generate-initial-state
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validatePWAFeatures } from '../app/data/pwa-features.schema'
import {
  assertInitialCompatibilityComplete,
  validateInitialCompatibility,
  type InitialCompatibility
} from '../app/data/initial-compatibility.schema'
import {
  useBrowserSupport,
  type BrowserId,
  type FeatureInput
} from '../app/composables/useBrowserSupport'
import {
  BROWSER_IDS,
  BRAND_BY_BROWSER
} from '../app/composables/browserIds'
import {
  getBrowserReleases,
  getMdnUrlFromBcd,
  type BrowserRelease
} from '../app/utils/canIUseLoader'
import {
  CANIUSE_SNAPSHOT_URL,
  MDN_BCD_SNAPSHOT_URL
} from '../app/utils/compatibilityData'
import { installSnapshotFileFetcher } from './readSnapshots'

const here = dirname(fileURLToPath(import.meta.url))
const featuresPath = join(here, '../app/data/pwa-features.json')
const outPath = join(here, '../app/data/initial-compatibility.json')
const publicDataDir = join(here, '../public/data')
const check = process.argv.includes('--check')

const missingSnapshots = [CANIUSE_SNAPSHOT_URL, MDN_BCD_SNAPSHOT_URL]
  .map(url => join(publicDataDir, url.replace(/^\/data\//, '')))
  .filter(file => !existsSync(file))
if (missingSnapshots.length > 0) {
  throw new Error(
    `Missing data snapshots: ${missingSnapshots.join(', ')}. `
    + 'Run pnpm run generate-data-snapshots first.'
  )
}

installSnapshotFileFetcher(publicDataDir)

const featureGroups = validatePWAFeatures(
  JSON.parse(readFileSync(featuresPath, 'utf8'))
)
const features: FeatureInput[] = featureGroups.flatMap(group =>
  group.categories.flatMap(category =>
    category.features.map(feature => ({
      id: feature.id,
      canIUseId: feature.canIUseId,
      mdnBcdPath: feature.mdnBcdPath,
      status: feature.status
    }))
  )
)

const {
  loadBrowserVersions,
  loadMultipleSupport,
  getSupport,
  browserVersions
} = useBrowserSupport()

await loadBrowserVersions()
await loadMultipleSupport(features)

const versions = { ...browserVersions.value }
const support = Object.fromEntries(
  features.map(feature => [
    feature.id,
    getSupport(feature.id, feature.canIUseId, feature.mdnBcdPath)
  ])
)
const releasesByBrowser: Partial<Record<BrowserId, BrowserRelease[]>> = {}
for (const browserId of BROWSER_IDS) {
  releasesByBrowser[browserId] = await getBrowserReleases(
    browserId,
    versions[BRAND_BY_BROWSER[browserId]]
  )
}

const mdnUrls: Record<string, string> = {}
for (const feature of features) {
  if (!feature.mdnBcdPath) continue
  const url = await getMdnUrlFromBcd(feature.mdnBcdPath)
  if (url) mdnUrls[feature.id] = url
}

const state: InitialCompatibility = validateInitialCompatibility({
  browserVersions: versions,
  releasesByBrowser,
  support,
  mdnUrls
})
assertInitialCompatibilityComplete(state, features)
const body = `${JSON.stringify(state, null, 2)}\n`

if (check) {
  if (!existsSync(outPath) || readFileSync(outPath, 'utf8') !== body) {
    throw new Error(
      'app/data/initial-compatibility.json is stale. Run pnpm run update-caniuse '
      + 'and commit the regenerated file.'
    )
  }
  console.log('Initial compatibility state matches the snapshots')
} else {
  writeFileSync(outPath, body, 'utf8')
  console.log(
    `Wrote ${outPath} (${features.length} features, `
    + `${Object.keys(mdnUrls).length} MDN URLs)`
  )
}
