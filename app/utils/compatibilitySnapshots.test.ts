import { describe, expect, test } from 'vitest'
import type { PWAFeatureGroup } from '../data/pwa-features.schema'
import {
  buildCompatibilitySnapshots,
  collectSnapshotRefs,
  resolveBcdMdnUrl
} from './compatibilitySnapshots'

const groups: PWAFeatureGroup[] = [
  {
    id: 'group',
    name: 'Group',
    description: '',
    categories: [
      {
        id: 'category',
        name: 'Category',
        description: '',
        features: [
          {
            id: 'alpha',
            name: 'Alpha',
            description: '',
            canIUseId: 'alpha',
            mdnBcdPath: 'api.Alpha'
          },
          {
            id: 'manifest',
            name: 'Manifest',
            description: '',
            canIUseId: 'web-app-manifest'
          },
          {
            id: 'beta-sub',
            name: 'Beta sub',
            description: '',
            mdnBcdPath: 'api.Beta.sub'
          }
        ]
      }
    ]
  }
]

const agent = (browser: string, current_version: string) => ({
  browser,
  current_version,
  version_list: []
})

const support = (version_added = '100') => ({
  chrome: { version_added },
  chrome_android: { version_added },
  firefox: { version_added },
  firefox_android: { version_added },
  safari: { version_added },
  safari_ios: { version_added }
})

function makeCaniUse(includeAlpha = true) {
  return {
    agents: {
      and_chr: agent('Chrome', '120'),
      and_ff: agent('Firefox', '120'),
      ios_saf: agent('Safari', '17'),
      edge: agent('Edge', '120')
    },
    data: {
      ...(includeAlpha
        ? {
            alpha: {
              stats: {
                and_chr: { 120: 'y' },
                and_ff: { 120: 'y' },
                ios_saf: { 17: 'y' },
                chrome: { 120: 'y' },
                firefox: { 120: 'y' },
                safari: { 17: 'y' },
                edge: { 120: 'y' }
              }
            }
          }
        : {}),
      unused: {
        stats: { chrome: { 120: 'y' } }
      }
    }
  }
}

function makeBcd(includeBeta = true) {
  return {
    browsers: {
      chrome: { releases: { 120: { release_date: '2024-01-01', status: 'current' } } },
      chrome_android: { releases: { 120: { release_date: '2024-01-01', status: 'current' } } },
      firefox: { releases: { 120: { release_date: '2024-01-01', status: 'current' } } },
      firefox_android: { releases: { 120: { release_date: '2024-01-01', status: 'current' } } },
      safari: { releases: { 17: { release_date: '2024-01-01', status: 'current' } } },
      safari_ios: { releases: { 17: { release_date: '2024-01-01', status: 'current' } } }
    },
    api: {
      Alpha: {
        __compat: {
          mdn_url: 'https://developer.mozilla.org/docs/Web/API/Alpha',
          support: support(),
          status: { experimental: false, standard_track: true, deprecated: false }
        }
      },
      Beta: {
        __compat: {
          mdn_url: 'https://developer.mozilla.org/docs/Web/API/Beta',
          support: support('110')
        },
        ...(includeBeta
          ? {
              sub: {
                __compat: {
                  support: support('110'),
                  status: { experimental: true, standard_track: true, deprecated: false }
                }
              }
            }
          : {})
      }
    }
  }
}

describe('collectSnapshotRefs', () => {
  test('deduplicates and sorts the catalog references', () => {
    const refs = collectSnapshotRefs(groups)

    expect(refs.canIUseIds).toEqual(['alpha', 'web-app-manifest'])
    expect(refs.mdnBcdPaths).toEqual(['api.Alpha', 'api.Beta.sub'])
  })
})

describe('resolveBcdMdnUrl', () => {
  test('walks up to the nearest parent mdn_url', () => {
    expect(resolveBcdMdnUrl(makeBcd(), 'api.Beta.sub')).toBe(
      'https://developer.mozilla.org/docs/Web/API/Beta'
    )
  })

  test('returns undefined when no ancestor has an mdn_url', () => {
    expect(resolveBcdMdnUrl({ api: { Alpha: {} } }, 'api.Alpha')).toBeUndefined()
  })
})

describe('buildCompatibilitySnapshots', () => {
  test('prunes caniuse to the three agents, required IDs, and six stats keys', () => {
    const result = buildCompatibilitySnapshots(
      makeCaniUse(),
      makeBcd(),
      groups
    )

    expect(result.missing).toEqual([])
    const caniUse = result.canIUse as {
      agents: Record<string, unknown>
      data: Record<string, { stats: Record<string, unknown> }>
    }

    expect(Object.keys(caniUse.agents).sort()).toEqual([
      'and_chr',
      'and_ff',
      'ios_saf'
    ])
    expect(Object.keys(caniUse.data)).toEqual(['alpha'])
    expect(Object.keys(caniUse.data.alpha!.stats).sort()).toEqual([
      'and_chr',
      'and_ff',
      'chrome',
      'firefox',
      'ios_saf',
      'safari'
    ])
    expect(caniUse.data.alpha!.stats.edge).toBeUndefined()
  })

  test('prunes BCD releases, feature support keys, and resolves mdn_url', () => {
    const result = buildCompatibilitySnapshots(
      makeCaniUse(),
      makeBcd(),
      groups
    )
    const bcd = result.mdnBcd as {
      browsers: Record<string, unknown>
      api: Record<
        string,
        {
          __compat?: Record<string, unknown>
          sub?: { __compat?: Record<string, unknown> }
        }
      >
    }

    expect(Object.keys(bcd.browsers).sort()).toEqual([
      'chrome',
      'chrome_android',
      'firefox',
      'firefox_android',
      'safari',
      'safari_ios'
    ])
    expect(bcd.api.Alpha!.__compat?.mdn_url).toBe(
      'https://developer.mozilla.org/docs/Web/API/Alpha'
    )
    expect(
      Object.keys(
        (bcd.api.Alpha!.__compat?.support ?? {}) as Record<string, unknown>
      ).sort()
    ).toEqual([
      'chrome',
      'chrome_android',
      'firefox',
      'firefox_android',
      'safari',
      'safari_ios'
    ])
    expect(bcd.api.Beta!.sub!.__compat?.mdn_url).toBe(
      'https://developer.mozilla.org/docs/Web/API/Beta'
    )
  })

  test('reports missing caniuse IDs and BCD paths, but exempts the universal special case', () => {
    const result = buildCompatibilitySnapshots(
      makeCaniUse(false),
      makeBcd(false),
      groups
    )

    expect(result.missing).toEqual([
      'canIUseId:alpha',
      'mdnBcdPath:api.Beta.sub'
    ])
  })

  test('throws when the caniuse payload does not match the upstream schema', () => {
    expect(() =>
      buildCompatibilitySnapshots({ nope: true }, makeBcd(), groups)
    ).toThrow(/caniuse/i)
  })

  test('reports a required BCD browser with no releases as missing', () => {
    const bcd = makeBcd()
    delete (bcd.browsers as Record<string, unknown>).safari_ios

    const result = buildCompatibilitySnapshots(makeCaniUse(), bcd, groups)

    expect(result.missing).toContain('bcdBrowser:safari_ios')
  })
})
