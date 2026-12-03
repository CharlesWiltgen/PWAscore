/**
 * Build-time pruner for the two upstream compatibility payloads.
 *
 * Only what the app reads is kept: the three caniuse mobile agents, the
 * caniuse feature stats for the six browser keys, the six BCD browser release
 * tables, and each catalogued BCD feature's __compat data for the six browser
 * keys. Paths that do not resolve are returned in `missing`; the generator
 * turns a non-empty list into a build failure.
 */

import type { PWAFeatureGroup } from '../data/pwa-features.schema'
import { safeParseCanIUseData } from '../schemas/canIUse'
import { UNIVERSALLY_SUPPORTED_FEATURES } from './compatibilityData'

type UnknownRecord = Record<string, unknown>

interface BcdReleaseSource {
  release_date?: string | null
  status?: string
}

interface BcdSource {
  browsers?: Record<
    string,
    { releases?: Record<string, BcdReleaseSource> }
  >
  [key: string]: unknown
}

export const CANIUSE_AGENT_KEYS = ['and_chr', 'and_ff', 'ios_saf'] as const

export const CANIUSE_STATS_KEYS = [
  'and_chr',
  'and_ff',
  'ios_saf',
  'chrome',
  'firefox',
  'safari'
] as const

export const BCD_BROWSER_KEYS = [
  'chrome',
  'chrome_android',
  'firefox',
  'firefox_android',
  'safari',
  'safari_ios'
] as const

export const BCD_SUPPORT_KEYS = [
  'chrome_android',
  'firefox_android',
  'safari_ios',
  'chrome',
  'firefox',
  'safari'
] as const

const UNIVERSAL = new Set<string>(UNIVERSALLY_SUPPORTED_FEATURES)

export interface SnapshotRefs {
  canIUseIds: string[]
  mdnBcdPaths: string[]
}

export interface SnapshotBuildResult {
  /** Validated against CanIUseDataSchema, so the runtime loader accepts it. */
  canIUse: unknown
  mdnBcd: UnknownRecord
  /** Human-readable refs that did not resolve upstream. */
  missing: string[]
}

function navigate(data: unknown, path: string): unknown {
  let current = data
  for (const part of path.split('.')) {
    current = (current as UnknownRecord | undefined)?.[part]
  }
  return current
}

/**
 * Resolve the nearest mdn_url at or above a feature path, matching the
 * runtime's parent-walk behavior.
 */
export function resolveBcdMdnUrl(
  bcd: unknown,
  path: string
): string | undefined {
  const parts = path.split('.')
  for (let length = parts.length; length > 0; length--) {
    const feature = navigate(bcd, parts.slice(0, length).join('.')) as
      | UnknownRecord
      | undefined
    if (!feature) continue

    const compat = feature.__compat as UnknownRecord | undefined
    if (!compat) continue

    const url = compat.mdn_url
    if (typeof url === 'string') return url
  }
  return undefined
}

export function collectSnapshotRefs(
  groups: PWAFeatureGroup[]
): SnapshotRefs {
  const canIUseIds = new Set<string>()
  const mdnBcdPaths = new Set<string>()

  for (const group of groups) {
    for (const category of group.categories) {
      for (const feature of category.features) {
        if (feature.canIUseId) canIUseIds.add(feature.canIUseId)
        if (feature.mdnBcdPath) mdnBcdPaths.add(feature.mdnBcdPath)
      }
    }
  }

  return {
    canIUseIds: [...canIUseIds].sort(),
    mdnBcdPaths: [...mdnBcdPaths].sort()
  }
}

function setNestedBcdPath(
  root: UnknownRecord,
  path: string,
  compat: UnknownRecord
): void {
  let current = root
  for (const part of path.split('.')) {
    if (
      typeof current[part] !== 'object'
      || current[part] === null
      || Array.isArray(current[part])
    ) {
      current[part] = {}
    }
    current = current[part] as UnknownRecord
  }
  current.__compat = compat
}

/**
 * Prune the upstream payloads down to the catalog's references.
 *
 * Throws when the upstream caniuse payload does not match the schema the
 * runtime validates against. Missing feature references are reported, not
 * thrown, so the generator can list every problem before failing the build.
 */
export function buildCompatibilitySnapshots(
  canIUseRaw: unknown,
  mdnBcdRaw: unknown,
  groups: PWAFeatureGroup[]
): SnapshotBuildResult {
  const parsedCanIUse = safeParseCanIUseData(canIUseRaw)
  const upstream = parsedCanIUse.data
  if (!parsedCanIUse.success || !upstream) {
    throw new Error(
      `caniuse data failed schema validation: ${parsedCanIUse.error}`
    )
  }

  if (
    typeof mdnBcdRaw !== 'object'
    || mdnBcdRaw === null
    || Array.isArray(mdnBcdRaw)
  ) {
    throw new Error('Expected BCD data to be an object')
  }
  const bcd = mdnBcdRaw as BcdSource

  const refs = collectSnapshotRefs(groups)
  const missing: string[] = []

  const canIUse = {
    agents: {} as Record<
      string,
      { browser: string, current_version: string, version_list: never[] }
    >,
    data: {} as Record<string, { stats: Record<string, Record<string, string>> }>
  }

  for (const key of CANIUSE_AGENT_KEYS) {
    const agent = upstream.agents[key]
    if (
      !agent
      || typeof agent.browser !== 'string'
      || typeof agent.current_version !== 'string'
    ) {
      missing.push(`canIUseAgent:${key}`)
      continue
    }
    canIUse.agents[key] = {
      browser: agent.browser,
      current_version: agent.current_version,
      version_list: []
    }
  }

  for (const id of refs.canIUseIds) {
    if (UNIVERSAL.has(id)) continue

    const feature = upstream.data[id]
    if (!feature?.stats) {
      missing.push(`canIUseId:${id}`)
      continue
    }

    const stats: Record<string, Record<string, string>> = {}
    for (const key of CANIUSE_STATS_KEYS) {
      const value = feature.stats[key]
      if (value !== undefined) stats[key] = value
    }
    canIUse.data[id] = { stats }
  }

  // Validate the pruned payload against the same schema the runtime uses, so
  // a layout mistake fails at build time rather than in the browser.
  const parsedPrunedCanIUse = safeParseCanIUseData(canIUse)
  const prunedCanIUse = parsedPrunedCanIUse.data
  if (!parsedPrunedCanIUse.success || !prunedCanIUse) {
    throw new Error(
      `pruned caniuse data failed schema validation: ${parsedPrunedCanIUse.error}`
    )
  }

  const prunedBcd: UnknownRecord = { browsers: {} }
  const upstreamBrowsers = bcd.browsers ?? {}
  const prunedBrowsers = prunedBcd.browsers as UnknownRecord

  for (const key of BCD_BROWSER_KEYS) {
    const releases = upstreamBrowsers[key]?.releases
    if (!releases) {
      missing.push(`bcdBrowser:${key}`)
      continue
    }

    const prunedReleases: UnknownRecord = {}
    for (const [version, info] of Object.entries(releases)) {
      if (!info) continue

      const release: UnknownRecord = {}
      if (info.release_date !== undefined) {
        release.release_date = info.release_date
      }
      if (info.status !== undefined) release.status = info.status
      prunedReleases[version] = release
    }
    prunedBrowsers[key] = { releases: prunedReleases }
  }

  for (const path of refs.mdnBcdPaths) {
    const feature = navigate(bcd, path) as UnknownRecord | undefined
    if (!feature) {
      missing.push(`mdnBcdPath:${path}`)
      continue
    }

    const compat = feature.__compat as UnknownRecord | undefined
    if (!compat) {
      missing.push(`mdnBcdPath:${path}`)
      continue
    }

    const prunedCompat: UnknownRecord = {}
    const mdnUrl = resolveBcdMdnUrl(bcd, path)
    if (mdnUrl) prunedCompat.mdn_url = mdnUrl

    if (
      typeof compat.support === 'object'
      && compat.support !== null
      && !Array.isArray(compat.support)
    ) {
      const supportSource = compat.support as UnknownRecord
      const support: UnknownRecord = {}
      for (const key of BCD_SUPPORT_KEYS) {
        if (supportSource[key] !== undefined) {
          support[key] = supportSource[key]
        }
      }
      prunedCompat.support = support
    }
    if (
      typeof compat.status === 'object'
      && compat.status !== null
      && !Array.isArray(compat.status)
    ) {
      prunedCompat.status = compat.status
    }

    setNestedBcdPath(prunedBcd, path, prunedCompat)
  }

  return {
    canIUse: prunedCanIUse,
    mdnBcd: prunedBcd,
    missing
  }
}
