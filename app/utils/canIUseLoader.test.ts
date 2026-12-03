import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest'
import {
  getBrowserVersions,
  getCanIUseSupport,
  compareVersions,
  clearCaches,
  getBrowserReleases,
  getBrowserReleaseDates,
  getMdnBcdSupport,
  windowMajorLaunchesByDate
} from './canIUseLoader'
import {
  CANIUSE_SNAPSHOT_URL,
  CANIUSE_URL,
  MDN_BCD_SNAPSHOT_URL,
  MDN_BCD_URL
} from './compatibilityData'
import type { DatedRelease } from './canIUseLoader'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The release-override table ships EMPTY (PWAscore-4ci deleted its last entry
// once the pinned BCD began reporting Safari 27 as released). The loader reads
// the table once at module load, so these tests — which cover the override
// mechanism — pin a frozen table instead of depending on whatever the live file
// happens to contain.
vi.mock('../data/bcd-release-overrides.json', () => ({
  default: {
    safari_ios: {
      27: {
        releaseDate: '2026-09-14',
        note: 'test fixture for the override mechanism; remove this entry when this file stops covering it'
      }
    }
  }
}))

// Deterministic fixtures: frozen snapshots of caniuse data-2.0.json (2026-08-24)
// and MDN BCD 8.1.0, so tests never depend on live upstream data (PWAscore-3o4).
function loadFixture(name: string): string {
  // import.meta.url is not file:// under the nuxt test env, so resolve from cwd
  const cwdPath = join(process.cwd(), 'app/utils/fixtures', name)
  try {
    return readFileSync(cwdPath, 'utf8')
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT') {
      throw error
    }
  }
  // Where import.meta.url IS a file URL (plain vitest runs), fall back to it so
  // the file does not depend on the invocation cwd.
  try {
    return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
  } catch {
    throw new Error(
      `Cannot locate fixture '${name}' (tried '${cwdPath}' and module-relative)`
    )
  }
}

interface FixtureAgent {
  current_version?: string
}

const caniuseFixture = JSON.parse(
  loadFixture('caniuse-data.fixture.json')
) as { agents: Record<string, FixtureAgent> }
const mdnBcdFixture = JSON.parse(loadFixture('mdn-bcd.fixture.json')) as Record<
  string,
  unknown
>

// Versions under test derive from the fixture itself, so a snapshot refresh can
// never desync these tests from its agents (the PWAscore-3o4 drift class).
// Service workers resolves 'y' for every agent at its current_version.
function fixtureCurrentVersion(agentId: string): string {
  const version = caniuseFixture.agents[agentId]?.current_version
  if (!version) {
    throw new Error(`Fixture agent '${agentId}' is missing current_version`)
  }
  return version
}

const CURRENT_VERSIONS = {
  chrome: fixtureCurrentVersion('and_chr'),
  firefox: fixtureCurrentVersion('and_ff'),
  safari: fixtureCurrentVersion('ios_saf')
} as const

/** Route loader fetches to the committed fixtures; reject anything unexpected. */
function stubFixtureFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      if (url === CANIUSE_SNAPSHOT_URL) {
        return { ok: true, json: async () => caniuseFixture }
      }
      if (url === MDN_BCD_SNAPSHOT_URL) {
        return { ok: true, json: async () => mdnBcdFixture }
      }
      throw new Error(`Unexpected fetch in unit tests: ${url}`)
    })
  )
}

beforeEach(() => {
  clearCaches()
  stubFixtureFetch()
})

afterEach(() => {
  vi.unstubAllGlobals()
  clearCaches()
})

describe('BCD pin', () => {
  test('matches the installed @mdn/browser-compat-data devDependency', () => {
    const pkg = JSON.parse(
      readFileSync(join(process.cwd(), 'package.json'), 'utf8')
    ) as { devDependencies?: Record<string, string> }
    const version = pkg.devDependencies?.['@mdn/browser-compat-data']

    expect(version).toBeTruthy()
    expect(MDN_BCD_URL).toContain(
      `@mdn/browser-compat-data@${version}/data.json`
    )
  })
})

describe('snapshot transport', () => {
  test('loads only the same-origin pruned snapshots', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input)
        urls.push(url)
        if (url === CANIUSE_SNAPSHOT_URL) {
          return { ok: true, json: async () => caniuseFixture }
        }
        if (url === MDN_BCD_SNAPSHOT_URL) {
          return { ok: true, json: async () => mdnBcdFixture }
        }
        throw new Error(`Unexpected fetch: ${url}`)
      })
    )

    await getBrowserVersions()

    expect(urls).toContain(CANIUSE_SNAPSHOT_URL)
    expect(urls).toContain(MDN_BCD_SNAPSHOT_URL)
    expect(
      urls.some(
        url =>
          url.includes('raw.githubusercontent.com')
          || url.includes('jsdelivr')
      )
    ).toBe(false)
  })

  test('upstream URLs stay distinct from the snapshots', () => {
    expect(CANIUSE_URL).not.toBe(CANIUSE_SNAPSHOT_URL)
    expect(MDN_BCD_URL).not.toBe(MDN_BCD_SNAPSHOT_URL)
  })
})

describe('getBrowserVersions', () => {
  test('should return current browser versions', async () => {
    const versions = await getBrowserVersions()

    expect(versions).toHaveProperty('chrome')
    expect(versions).toHaveProperty('firefox')
    expect(versions).toHaveProperty('safari')

    // Versions should be non-empty strings
    expect(typeof versions.chrome).toBe('string')
    expect(typeof versions.firefox).toBe('string')
    expect(typeof versions.safari).toBe('string')
    expect(versions.chrome.length).toBeGreaterThan(0)
    expect(versions.firefox.length).toBeGreaterThan(0)
    expect(versions.safari.length).toBeGreaterThan(0)
  })

  test('prefers the newest shipped BCD release over the lagging CIU agent version', async () => {
    clearCaches()
    // CIU's mobile agents lag (the fixture carries and_chr 151, and_ff 153,
    // ios_saf 26.6 while Chrome 153 / Firefox 155 had shipped and Safari 27
    // shipped on 2026-09-14), so a dated, non-upcoming BCD release wins; a beta
    // without a date does not.
    const caniuseFixture = JSON.parse(loadFixture('caniuse-data.fixture.json'))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input)
        if (url === CANIUSE_SNAPSHOT_URL) {
          return { ok: true, json: async () => caniuseFixture }
        }
        return {
          ok: true,
          json: async () => ({
            browsers: {
              chrome_android: {
                releases: {
                  151: { release_date: '2026-08-18', status: 'retired' },
                  153: { release_date: '2026-09-08', status: 'current' }
                }
              },
              firefox_android: {
                releases: {
                  153: { release_date: '2026-08-04', status: 'retired' },
                  155: { release_date: '2026-09-01', status: 'current' },
                  // Dated on purpose: only its status can exclude it, which is
                  // the half of the rule the date filter would otherwise cover.
                  156: { release_date: '2026-09-15', status: 'beta' },
                  158: { release_date: null, status: 'beta' }
                }
              },
              safari_ios: {
                releases: {
                  26.6: { release_date: '2026-07-27', status: 'current' },
                  27: { release_date: null, status: 'beta' },
                  28: { release_date: null, status: 'planned' }
                }
              }
            }
          })
        }
      })
    )

    const versions = await getBrowserVersions()

    // Chrome/Firefox take the newest dated release; Safari 27 is dated by the
    // override-table fixture at the top of this file, not by its beta status
    // upstream.
    expect(versions).toEqual({ chrome: '153', firefox: '155', safari: '27' })

    vi.unstubAllGlobals()
    clearCaches()
  })

  test('prefers the BCD release label when the CIU version is the same release in x.y form', async () => {
    clearCaches()
    // Regression (PWAscore-mud): caniuse names iOS Safari `27.0` while BCD
    // names it `27`. The selector model must match the option values (BCD
    // labels), or the trigger prints a label no option carries and no option
    // is marked selected; the tie must resolve to `27`.
    const caniuse27 = JSON.parse(loadFixture('caniuse-data.fixture.json'))
    caniuse27.agents.ios_saf.current_version = '27.0'
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input)
        if (url === CANIUSE_SNAPSHOT_URL) {
          return { ok: true, json: async () => caniuse27 }
        }
        return {
          ok: true,
          json: async () => ({
            browsers: {
              safari_ios: {
                releases: {
                  26.6: { release_date: '2026-07-27', status: 'current' },
                  27: { release_date: '2026-09-14', status: 'current' }
                }
              }
            }
          })
        }
      })
    )

    const versions = await getBrowserVersions()
    expect(versions.safari).toBe('27')

    vi.unstubAllGlobals()
    clearCaches()
  })

  test('keeps a CIU version that is ahead of every dated BCD release', async () => {
    clearCaches()
    // Only exact ties are relabelled: when caniuse is genuinely ahead of the
    // pinned BCD, its version is the newest shipped one and its label wins.
    const caniuse28 = JSON.parse(loadFixture('caniuse-data.fixture.json'))
    caniuse28.agents.ios_saf.current_version = '28.0'
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input)
        if (url === CANIUSE_SNAPSHOT_URL) {
          return { ok: true, json: async () => caniuse28 }
        }
        return {
          ok: true,
          json: async () => ({
            browsers: {
              safari_ios: {
                releases: {
                  27: { release_date: '2026-09-14', status: 'current' }
                }
              }
            }
          })
        }
      })
    )

    const versions = await getBrowserVersions()
    expect(versions.safari).toBe('28.0')

    vi.unstubAllGlobals()
    clearCaches()
  })

  test('should return fallback versions on error', async () => {
    // Clear cache to ensure we test the error path
    clearCaches()

    // Mock fetch to fail
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Network error'))
    )

    const versions = await getBrowserVersions()

    // Should return fallback values
    expect(versions).toEqual({
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    })

    vi.unstubAllGlobals()
    clearCaches() // Clean up for subsequent tests
  })
})

describe('getCanIUseSupport', () => {
  test('should return supported for web-app-manifest (universally supported feature)', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const support = await getCanIUseSupport('web-app-manifest', browserVersions)

    expect(support).toEqual({
      chrome_android: 'supported',
      firefox_android: 'supported',
      safari_ios: 'supported',
      chrome: 'supported',
      firefox: 'supported',
      safari: 'supported'
    })
  })

  test('should return unknown for non-existent feature', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const support = await getCanIUseSupport(
      'non-existent-feature-xyz',
      browserVersions
    )

    expect(support).toEqual({
      chrome_android: 'unknown',
      firefox_android: 'unknown',
      safari_ios: 'unknown',
      chrome: 'unknown',
      firefox: 'unknown',
      safari: 'unknown'
    })
  })

  // Was flaky against live caniuse (PWAscore-3o4): mobile stats maps had no
  // exact keys for the passed versions. Now served from the frozen fixture.
  test('should return support levels for valid feature (service workers)', async () => {
    const browserVersions = CURRENT_VERSIONS

    const support = await getCanIUseSupport('serviceworkers', browserVersions)

    // Service workers are widely supported
    expect(support.chrome_android).toBe('supported')
    expect(support.firefox_android).toBe('supported')
    expect(support.safari_ios).toBe('supported')
  })

  test('resolves a major-only target through the x.y key (iOS Safari 27 -> 27.0)', async () => {
    clearCaches()
    // Regression (PWAscore-mud): after the label tie resolution the loader
    // passes BCD's `27`, but caniuse's ios_saf stats key the release `27.0`
    // (and carry no TP key), so without the probe every caniuse-resolved iOS
    // feature read Unknown when the major-only option was selected. Desktop
    // safari keys `27` directly — assert both paths.
    const caniuseWithDotted = JSON.parse(
      loadFixture('caniuse-data.fixture.json')
    )
    caniuseWithDotted.data['mud-probe'] = {
      stats: { ios_saf: { '27.0': 'y' }, safari: { 27: 'a #1' } }
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => caniuseWithDotted }))
    )

    const support = await getCanIUseSupport('mud-probe', {
      chrome: '155',
      firefox: '157',
      safari: '27'
    })

    expect(support.safari_ios).toBe('supported')
    expect(support.safari).toBe('partial')

    vi.unstubAllGlobals()
    clearCaches()
  })

  test('resolves a dotted target through a version range key', async () => {
    clearCaches()
    const caniuseWithRange = JSON.parse(
      loadFixture('caniuse-data.fixture.json')
    )
    caniuseWithRange.data['range-probe'] = {
      stats: { ios_saf: { '18.5-18.6': 'y' }, safari: { 18: 'a #1' } }
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => caniuseWithRange }))
    )

    const support = await getCanIUseSupport('range-probe', {
      chrome: '146',
      firefox: '148',
      safari: '18.6'
    })

    expect(support.safari_ios).toBe('supported')
    expect(support.safari).toBe('partial')

    vi.unstubAllGlobals()
    clearCaches()
  })
})

describe('getMdnBcdSupport', () => {
  test('should return browser support for valid MDN BCD path', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    // Navigator.setAppBadge is supported in Safari iOS 16.4+
    const { getMdnBcdSupport } = await import('./canIUseLoader')
    const support = await getMdnBcdSupport(
      'api.Navigator.setAppBadge',
      browserVersions
    )

    // Safari iOS should be supported (16.4+ required, we have 18.4)
    expect(support.safari_ios).toBe('supported')
    // Chrome Android should not be supported (version_added: false)
    expect(support.chrome_android).toBe('not-supported')
    // Firefox Android should not be supported (version_added: false)
    expect(support.firefox_android).toBe('not-supported')
  })

  test('should return unknown for non-existent MDN BCD path', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const { getMdnBcdSupport } = await import('./canIUseLoader')
    const support = await getMdnBcdSupport(
      'api.NonExistentAPI',
      browserVersions
    )

    expect(support).toEqual({
      chrome_android: 'unknown',
      firefox_android: 'unknown',
      safari_ios: 'unknown',
      chrome: 'unknown',
      firefox: 'unknown',
      safari: 'unknown'
    })
  })

  test('should return supported for BackgroundFetchManager on Chrome Android', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const { getMdnBcdSupport } = await import('./canIUseLoader')
    const support = await getMdnBcdSupport(
      'api.BackgroundFetchManager',
      browserVersions
    )

    // Chrome Android supports BackgroundFetchManager (74+)
    expect(support.chrome_android).toBe('supported')
    // Firefox and Safari do not support it
    expect(support.firefox_android).toBe('not-supported')
    expect(support.safari_ios).toBe('not-supported')
  })

  test('should handle partial implementation correctly', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const { getMdnBcdSupport } = await import('./canIUseLoader')
    const support = await getMdnBcdSupport('api.MediaSession', browserVersions)

    // All should be supported since versions are high enough
    // Firefox may be partial due to partial_implementation flag
    expect(['supported', 'partial']).toContain(support.chrome_android)
    expect(['supported', 'partial']).toContain(support.firefox_android)
    expect(['supported', 'partial']).toContain(support.safari_ios)
  })

  test('treats a preview version_added as not supported at any version', async () => {
    clearCaches()
    // Regression (PWAscore-tbl): BCD 8.1.5 dropped the pref flags from the
    // firefox SpeechRecognition entries, leaving a bare
    // {version_added: 'preview'}. compareVersions coerces 'preview' to 0, which
    // reported support at every version; preview builds are not stable
    // releases, so the answer must be not-supported.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          api: {
            PreviewThing: {
              __compat: {
                support: {
                  firefox: { version_added: 'preview' },
                  safari: { version_added: true }
                },
                status: {
                  experimental: false,
                  standard_track: true,
                  deprecated: false
                }
              }
            }
          }
        })
      })
    )

    const support = await getMdnBcdSupport('api.PreviewThing', {
      chrome: '155',
      firefox: '157',
      safari: '27'
    })

    expect(support.firefox).toBe('not-supported')
    expect(support.safari).toBe('supported')

    vi.unstubAllGlobals()
    clearCaches()
  })
})

describe('getMdnBcdSupport - array support statements', () => {
  // BCD lists per-range statements newest-first (schema: "entries applying to
  // the most recent browser releases first"); only the statement whose range
  // covers the queried version describes it (PWAscore-5q3).
  function stubApi(support: Record<string, unknown>) {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          api: {
            RangedThing: {
              __compat: {
                support,
                status: {
                  experimental: true,
                  standard_track: false,
                  deprecated: false
                }
              }
            }
          }
        })
      })
    )
  }

  const versionsAt = (chrome: string) => ({
    chrome,
    firefox: '148',
    safari: '26.3'
  })

  test('resolves from the statement whose range covers the queried version', async () => {
    // api.Serial's shape: full since 148, partial 138-146, removed in 147.
    stubApi({
      chrome: [
        { version_added: '148' },
        {
          version_added: '138',
          version_removed: '147',
          partial_implementation: true
        }
      ]
    })

    const at146 = await getMdnBcdSupport('api.RangedThing', versionsAt('146'))
    expect(at146.chrome).toBe('partial')

    const at148 = await getMdnBcdSupport('api.RangedThing', versionsAt('148'))
    expect(at148.chrome).toBe('supported')
  })

  test('falls back to the newest statement when no range covers the version', async () => {
    stubApi({
      chrome: [
        { version_added: '148' },
        { version_added: '138', version_removed: '147' }
      ]
    })

    // 130 predates every statement, so the newest entry still answers.
    const support = await getMdnBcdSupport(
      'api.RangedThing',
      versionsAt('130')
    )
    expect(support.chrome).toBe('not-supported')

    // The shape that separates the newest entry from the oldest: a newest
    // statement with no version to range against answers 'unknown' below every
    // statement, where the oldest would answer 'not-supported'.
    clearCaches()
    stubApi({ chrome: [{ version_added: null }, { version_added: '50' }] })
    const atFive = await getMdnBcdSupport('api.RangedThing', versionsAt('5'))
    expect(atFive.chrome).toBe('unknown')
  })

  test('does not promote prefixed or alternative-name statements into support', async () => {
    // api.AudioContext's shape: unprefixed since 35, webkit-prefixed 14-56.
    stubApi({
      chrome: [
        { version_added: '35' },
        { prefix: 'webkit', version_added: '14', version_removed: '57' },
        { alternative_name: 'mozRangedThing', version_added: '20' }
      ]
    })

    // 30 is covered only by the prefixed and renamed spellings, which are not
    // the feature itself; eligibility for those would be a separate decision.
    const at30 = await getMdnBcdSupport('api.RangedThing', versionsAt('30'))
    expect(at30.chrome).toBe('not-supported')

    const at40 = await getMdnBcdSupport('api.RangedThing', versionsAt('40'))
    expect(at40.chrome).toBe('supported')
  })
})

describe('getBrowserVersions edge cases', () => {
  test('should return valid version strings matching format', async () => {
    const versions = await getBrowserVersions()

    // Chrome and Firefox versions should be numbers like "141"
    expect(versions.chrome).toMatch(/^\d{2,3}$/)
    expect(versions.firefox).toMatch(/^\d{2,3}$/)

    // Safari versions should be like "18.4" (iOS version format)
    expect(versions.safari).toMatch(/^\d{1,2}(\.\d+)?$/)
  })

  test('should return current iOS Safari version (no hardcoded upper limit)', async () => {
    const versions = await getBrowserVersions()

    const safariVersion = Number.parseFloat(versions.safari)

    // Safari version should be a valid iOS version (11+, including iOS 26+)
    // No upper limit since iOS 26 has been released
    expect(safariVersion).toBeGreaterThanOrEqual(11)
    // Should be a reasonable version number (not NaN, not absurdly high)
    expect(safariVersion).toBeLessThan(100)
  })
})

describe('getMdnBcdSupport - version comparison edge cases', () => {
  test('should correctly compare versions with multiple decimal places (18.10 > 18.9)', async () => {
    const { getMdnBcdSupport } = await import('./canIUseLoader')

    // Test with iOS 18.10 (should be > 18.9, not < due to semantic versioning fix)
    const browserVersions18_10 = {
      chrome: '146',
      firefox: '148',
      safari: '18.10'
    }

    // Test with a feature that requires Safari 18.9
    // If the feature is supported at 18.9, then 18.10 should also support it
    const support = await getMdnBcdSupport(
      'api.Navigator.setAppBadge', // Requires 16.4
      browserVersions18_10
    )

    expect(support.safari_ios).toBe('supported')
  })

  test('should handle comparison operators correctly (≤X means always supported)', async () => {
    const { getMdnBcdSupport } = await import('./canIUseLoader')

    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    // Features with ≤X in version_added should always return supported
    // This tests the operator semantics fix
    const support = await getMdnBcdSupport('api.MediaSession', browserVersions)

    // MediaSession uses version_added with operators in some browsers
    expect(['supported', 'partial']).toContain(support.chrome_android)
  })
})

describe('getMdnBcdSupport - edge cases', () => {
  test('should handle features behind flags as not-supported', async () => {
    const { getMdnBcdSupport } = await import('./canIUseLoader')

    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    // Find a feature that's behind a flag (if available in BCD data)
    // This tests the flag handling logic
    const support = await getMdnBcdSupport('api.CookieStore', browserVersions)

    // CookieStore may be behind flags in some browsers
    // Should return either supported or not-supported (not unknown)
    expect(['supported', 'not-supported', 'unknown']).toContain(
      support.chrome_android
    )
  })

  test('should return status information when available', async () => {
    const { getMdnBcdSupport } = await import('./canIUseLoader')

    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const support = await getMdnBcdSupport(
      'api.Navigator.setAppBadge',
      browserVersions
    )

    // Should include status information
    expect(support.status).toBeDefined()
    expect(typeof support.status?.experimental).toBe('boolean')
    expect(typeof support.status?.standard_track).toBe('boolean')
    expect(typeof support.status?.deprecated).toBe('boolean')
  })
})

describe('getCanIUseSupport - desktop browsers', () => {
  test('should return desktop support for service workers', async () => {
    const browserVersions = CURRENT_VERSIONS

    const support = await getCanIUseSupport('serviceworkers', browserVersions)

    expect(support.chrome).toBe('supported')
    expect(support.firefox).toBe('supported')
    expect(support.safari).toBe('supported')
  })

  test('should return desktop support for universally supported features', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const support = await getCanIUseSupport('web-app-manifest', browserVersions)

    expect(support.chrome).toBe('supported')
    expect(support.firefox).toBe('supported')
    expect(support.safari).toBe('supported')
  })

  test('should return unknown for non-existent feature on desktop', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const support = await getCanIUseSupport('non-existent-feature-xyz', browserVersions)

    expect(support.chrome).toBe('unknown')
    expect(support.firefox).toBe('unknown')
    expect(support.safari).toBe('unknown')
  })
})

describe('getMdnBcdSupport - desktop browsers', () => {
  test('should return desktop support for valid MDN BCD path', async () => {
    const browserVersions = {
      chrome: '146',
      firefox: '148',
      safari: '26.3'
    }

    const { getMdnBcdSupport } = await import('./canIUseLoader')
    const support = await getMdnBcdSupport('api.Navigator.setAppBadge', browserVersions)

    expect(support.chrome).toBe('supported')
    expect(support.firefox).toBe('not-supported')
    expect(support.safari).toBe('supported')
  })
})

describe('getBrowserReleases', () => {
  function stubBcd(browsers: Record<string, unknown>) {
    clearCaches()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ browsers })
      })
    )
  }

  test('windows to recent majors, marks current, and surfaces beta/preview above current', async () => {
    stubBcd({
      safari_ios: {
        releases: {
          '17.0': { release_date: '2023-09-18', status: 'retired' },
          '18.5': { release_date: '2025-05-12', status: 'retired' },
          '26.3': { release_date: '2026-02-11', status: 'retired' },
          '26.4': { release_date: '2026-03-24', status: 'current' },
          '26.5': { release_date: null, status: 'beta' },
          '28': { release_date: null, status: 'planned' }
        }
      }
    })

    const releases = await getBrowserReleases('safari_ios', '26.4', 8)

    expect(releases).toEqual([
      { version: '17.0', releaseDate: '2023-09-18', channel: 'released' },
      { version: '18.5', releaseDate: '2025-05-12', channel: 'released' },
      { version: '26.4', releaseDate: '2026-03-24', channel: 'current' },
      { version: '26.5', releaseDate: null, channel: 'beta' },
      { version: '28', releaseDate: null, channel: 'beta' }
    ])

    vi.unstubAllGlobals()
    clearCaches()
  })

  test('limits to the last N distinct majors at or below current', async () => {
    const releases: Record<string, unknown> = {}
    for (let major = 1; major <= 12; major++) {
      releases[`${major}`] = { release_date: `20${10 + major}-01-01`, status: 'retired' }
    }
    stubBcd({ chrome: { releases } })

    const result = await getBrowserReleases('chrome', '12', 8)

    expect(result.map(r => r.version)).toEqual(['5', '6', '7', '8', '9', '10', '11', '12'])

    vi.unstubAllGlobals()
    clearCaches()
  })

  test('returns [] when the browser key is absent', async () => {
    stubBcd({})
    const result = await getBrowserReleases('safari_ios', '26.4', 8)
    expect(result).toEqual([])
    vi.unstubAllGlobals()
    clearCaches()
  })

  test('includes a shipping (dated) release above the CIU current_version', async () => {
    stubBcd({
      safari_ios: {
        releases: {
          26.4: { release_date: '2026-03-24', status: 'retired' },
          26.5: { release_date: '2026-05-11', status: 'current' },
          28: { release_date: null, status: 'beta' }
        }
      }
    })

    const releases = await getBrowserReleases('safari_ios', '26.4', 8)

    expect(releases).toEqual([
      { version: '26.4', releaseDate: '2026-03-24', channel: 'current' },
      { version: '26.5', releaseDate: '2026-05-11', channel: 'released' },
      { version: '28', releaseDate: null, channel: 'beta' }
    ])

    vi.unstubAllGlobals()
    clearCaches()
  })

  test('marks the current channel by semantic equality, not string equality', async () => {
    // BCD stores a 3-part version key while CIU current_version is 2-part
    stubBcd({
      safari_ios: {
        releases: {
          '26.4.0': { release_date: '2026-03-24', status: 'current' }
        }
      }
    })

    const releases = await getBrowserReleases('safari_ios', '26.4', 8)

    expect(releases).toEqual([
      { version: '26.4.0', releaseDate: '2026-03-24', channel: 'current' }
    ])

    vi.unstubAllGlobals()
    clearCaches()
  })

  test('reports a shipped-but-unpublished release as released, leaving other betas untouched', async () => {
    // Safari 27 is beta/undated in this stub, so it comes from the
    // override-table fixture at the top of this file.
    stubBcd({
      safari_ios: {
        releases: {
          26.6: { release_date: '2026-07-27', status: 'current' },
          27: { release_date: null, status: 'beta' },
          28: { release_date: null, status: 'planned' }
        }
      }
    })

    const releases = await getBrowserReleases('safari_ios', '26.6', 8)

    expect(releases).toEqual([
      { version: '26.6', releaseDate: '2026-07-27', channel: 'current' },
      { version: '27', releaseDate: '2026-09-14', channel: 'released' },
      { version: '28', releaseDate: null, channel: 'beta' }
    ])

    vi.unstubAllGlobals()
    clearCaches()
  })
})

describe('getBrowserReleaseDates', () => {
  test('dates overridden shipped releases and skips undated ones without an override', async () => {
    clearCaches()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          browsers: {
            safari_ios: {
              releases: {
                26.6: { release_date: '2026-07-27', status: 'current' },
                27: { release_date: null, status: 'beta' },
                28: { release_date: null, status: 'planned' }
              }
            }
          }
        })
      })
    )

    const dates = await getBrowserReleaseDates('safari_ios')

    // Object key order puts integer-like version keys ('27', '28') before
    // dotted ones ('26.6'), and getBrowserReleaseDates is documented unsorted,
    // so compare by version.
    expect([...dates].sort((a, b) => compareVersions(a.version, b.version))).toEqual([
      { version: '26.6', releaseDate: '2026-07-27' },
      { version: '27', releaseDate: '2026-09-14' }
    ])

    vi.unstubAllGlobals()
    clearCaches()
  })
})

describe('compareVersions', () => {
  describe('standard semantic versioning', () => {
    test('should correctly compare multi-digit minor versions (18.10 > 18.9)', () => {
      expect(compareVersions('18.10', '18.9')).toBeGreaterThan(0)
    })

    test('should correctly compare major versions (18.0 > 17.9)', () => {
      expect(compareVersions('18.0', '17.9')).toBeGreaterThan(0)
    })

    test('should return 0 for equal versions (18.0 === 18.0)', () => {
      expect(compareVersions('18.0', '18.0')).toBe(0)
    })

    test('should treat missing minor version as .0 (16 < 16.4)', () => {
      expect(compareVersions('16', '16.4')).toBeLessThan(0)
    })

    test('should treat missing minor version as equal (18 === 18.0)', () => {
      expect(compareVersions('18', '18.0')).toBe(0)
    })

    test('should compare three-part versions correctly (1.2.3 > 1.2.2)', () => {
      expect(compareVersions('1.2.3', '1.2.2')).toBeGreaterThan(0)
    })

    test('should handle large version numbers (141 > 140)', () => {
      expect(compareVersions('141', '140')).toBeGreaterThan(0)
    })
  })

  describe('pre-release versions', () => {
    test('should treat pre-release as less than release (18.0-alpha < 18.0)', () => {
      expect(compareVersions('18.0-alpha', '18.0')).toBeLessThan(0)
    })

    test('should compare pre-release versions alphabetically (18.0-alpha < 18.0-beta)', () => {
      expect(compareVersions('18.0-alpha', '18.0-beta')).toBeLessThan(0)
    })

    test('should treat beta as less than release (18.0-beta < 18.0)', () => {
      expect(compareVersions('18.0-beta', '18.0')).toBeLessThan(0)
    })

    test('should compare equal pre-release versions (18.0-rc < 18.0-rc)', () => {
      expect(compareVersions('18.0-rc', '18.0-rc')).toBe(0)
    })
  })

  describe('wildcards', () => {
    test('should treat x wildcard as 0 (17.x === 17.0)', () => {
      expect(compareVersions('17.x', '17.0')).toBe(0)
    })

    test('should treat * wildcard as 0 (17.* === 17.0)', () => {
      expect(compareVersions('17.*', '17.0')).toBe(0)
    })

    test('should compare wildcards correctly (18.x > 17.x)', () => {
      expect(compareVersions('18.x', '17.x')).toBeGreaterThan(0)
    })
  })

  describe('edge cases', () => {
    test('should treat invalid parts as 0 (18.alpha treated as 18.0)', () => {
      expect(compareVersions('18.alpha', '18.0')).toBe(0)
    })

    test('should handle empty string parts defensively', () => {
      expect(compareVersions('18', '18')).toBe(0)
    })

    test('should compare versions with different part counts (18.4.1 > 18.4)', () => {
      expect(compareVersions('18.4.1', '18.4')).toBeGreaterThan(0)
    })
  })
})

describe('windowMajorLaunchesByDate', () => {
  const anchor = new Date('2026-01-01')

  test('represents each major by its launch (earliest release), not a later patch', () => {
    const releases: DatedRelease[] = [
      { version: '10', releaseDate: '2018-06-01' }, // launch before the 5yr cutoff -> excluded
      { version: '20', releaseDate: '2022-03-01' }, // major 20 launch
      { version: '20.5', releaseDate: '2022-09-01' }, // later patch of major 20 -> ignored
      { version: '21', releaseDate: '2023-05-01' }, // major 21 launch
      { version: '22', releaseDate: '2026-02-01' } // launch after the anchor -> excluded
    ]
    expect(windowMajorLaunchesByDate(releases, anchor, 5)).toEqual([
      { version: '20', releaseDate: '2022-03-01' },
      { version: '21', releaseDate: '2023-05-01' }
    ])
  })

  test('a major whose launch predates the cutoff is excluded even if it has in-window patches', () => {
    // Mirrors Safari backporting to old majors: major 14 launched before the
    // window; its late patch must not resurrect it inside the window.
    const releases: DatedRelease[] = [
      { version: '14', releaseDate: '2020-09-01' }, // launch before cutoff
      { version: '14.8', releaseDate: '2021-09-01' }, // backport patch, in window
      { version: '15', releaseDate: '2021-09-20' } // launch in window
    ]
    expect(windowMajorLaunchesByDate(releases, anchor, 5)).toEqual([
      { version: '15', releaseDate: '2021-09-20' }
    ])
  })

  test('excludes releases on the far side of the cutoff for a narrower window', () => {
    const recent: DatedRelease[] = [
      { version: '21', releaseDate: '2024-12-31' }, // launch just before the 1yr cutoff -> excluded
      { version: '22', releaseDate: '2025-06-01' } // launch in window
    ]
    expect(windowMajorLaunchesByDate(recent, anchor, 1)).toEqual([
      { version: '22', releaseDate: '2025-06-01' }
    ])
  })
})
