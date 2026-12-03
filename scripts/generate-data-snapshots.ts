/// <reference types="node" />
/**
 * Build-time generator for the same-origin compatibility snapshots.
 *
 * Downloads the pinned upstream caniuse + MDN BCD payloads, prunes them to the
 * catalog's references, and writes public/data/*.json. Fails the build when any
 * catalogued canIUseId or mdnBcdPath does not resolve upstream.
 *
 * Run: pnpm run generate-data-snapshots
 * Dev convenience: --if-missing skips the download when both files already exist.
 */

import { gzipSync } from 'node:zlib'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CANIUSE_SNAPSHOT_URL,
  CANIUSE_URL,
  MDN_BCD_SNAPSHOT_URL,
  MDN_BCD_URL
} from '../app/utils/compatibilityData'
import { buildCompatibilitySnapshots } from '../app/utils/compatibilitySnapshots'
import { validatePWAFeatures } from '../app/data/pwa-features.schema'
import { writeImmutableSnapshot } from './snapshotFiles'

const here = dirname(fileURLToPath(import.meta.url))
const publicDataDir = join(here, '../public/data')
const featuresPath = join(here, '../app/data/pwa-features.json')
const ifMissing = process.argv.includes('--if-missing')

async function fetchJson(url: string, label: string): Promise<unknown> {
  console.log(`Fetching ${label}: ${url}`)
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
  if (!response.ok) {
    throw new Error(`Failed to fetch ${label}: HTTP ${response.status}`)
  }
  return response.json()
}

function gzipKiB(body: string): string {
  return (gzipSync(Buffer.from(body), { level: 9 }).length / 1024).toFixed(1)
}

async function main(): Promise<void> {
  const canIUsePath = join(
    publicDataDir,
    CANIUSE_SNAPSHOT_URL.replace(/^\/data\//, '')
  )
  const bcdPath = join(
    publicDataDir,
    MDN_BCD_SNAPSHOT_URL.replace(/^\/data\//, '')
  )

  if (ifMissing) {
    const existing = [canIUsePath, bcdPath].every((path) => {
      try {
        return readFileSync(path).length > 0
      } catch {
        return false
      }
    })
    if (existing) {
      console.log('Data snapshots already exist; skipping generation')
      return
    }
  }

  const featureGroups = validatePWAFeatures(
    JSON.parse(readFileSync(featuresPath, 'utf8'))
  )

  const [canIUseRaw, mdnBcdRaw] = await Promise.all([
    fetchJson(CANIUSE_URL, 'CanIUse'),
    fetchJson(MDN_BCD_URL, 'MDN BCD')
  ])

  const { canIUse, mdnBcd, missing } = buildCompatibilitySnapshots(
    canIUseRaw,
    mdnBcdRaw,
    featureGroups
  )

  if (missing.length > 0) {
    throw new Error(
      'Data snapshot generation failed; the catalog references data the '
      + `pinned upstream payloads do not contain:\n${missing
        .map(ref => `  - ${ref}`)
        .join('\n')}`
    )
  }

  const canIUseBody = `${JSON.stringify(canIUse)}\n`
  const bcdBody = `${JSON.stringify(mdnBcd)}\n`

  mkdirSync(publicDataDir, { recursive: true })
  const canIUseResult = writeImmutableSnapshot(
    canIUsePath,
    canIUseBody,
    'caniuse',
    'CACHE_VERSION'
  )
  const bcdResult = writeImmutableSnapshot(
    bcdPath,
    bcdBody,
    'MDN BCD',
    'MDN_BCD_CACHE_VERSION'
  )

  console.log(
    `caniuse: ${(canIUseBody.length / 1024).toFixed(1)} KiB raw, `
    + `${gzipKiB(canIUseBody)} KiB gzip (${canIUseResult}) -> ${CANIUSE_SNAPSHOT_URL}`
  )
  console.log(
    `MDN BCD: ${(bcdBody.length / 1024).toFixed(1)} KiB raw, `
    + `${gzipKiB(bcdBody)} KiB gzip (${bcdResult}) -> ${MDN_BCD_SNAPSHOT_URL}`
  )
}

await main()
