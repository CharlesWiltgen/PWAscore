import { describe, expect, test } from 'vitest'
import initialCompatibilityData from './initial-compatibility.json'
import pwaFeaturesData from './pwa-features.json'
import { validatePWAFeatures } from './pwa-features.schema'
import {
  assertInitialCompatibilityComplete,
  validateInitialCompatibility
} from './initial-compatibility.schema'
import { BROWSER_IDS, BRAND_BY_BROWSER } from '../composables/browserIds'

const groups = validatePWAFeatures(pwaFeaturesData)
const features = groups.flatMap(group =>
  group.categories.flatMap(category => category.features)
)
const initial = validateInitialCompatibility(initialCompatibilityData)
const SUPPORT_LEVELS = ['supported', 'partial', 'not-supported', 'unknown']

describe('initial compatibility data', () => {
  test('covers every catalog feature', () => {
    expect(Object.keys(initial.support).sort()).toEqual(
      features.map(feature => feature.id).sort()
    )
  })

  test('has current versions and release lists for all six browsers', () => {
    expect(Object.keys(initial.browserVersions).sort()).toEqual([
      'chrome',
      'firefox',
      'safari'
    ])
    expect(Object.keys(initial.releasesByBrowser).sort()).toEqual([
      'chrome',
      'chrome_android',
      'firefox',
      'firefox_android',
      'safari',
      'safari_ios'
    ])
  })

  test('every release list contains its current version', () => {
    for (const browserId of BROWSER_IDS) {
      const brand = BRAND_BY_BROWSER[browserId]
      const currentVersion = initial.browserVersions[brand]
      const releases = initial.releasesByBrowser[browserId] ?? []

      expect(releases.length, `${browserId} releases`).toBeGreaterThan(0)
      const current = releases.find(
        release => release.version === currentVersion
      )
      expect(current, `${browserId} current ${currentVersion}`).toBeTruthy()
      expect(current?.channel, `${browserId} channel`).toBe('current')
    }
  })

  test('every MDN-backed feature has an MDN URL', () => {
    for (const feature of features) {
      if (!feature.mdnBcdPath) continue
      expect(initial.mdnUrls[feature.id], feature.id).toBeTruthy()
    }
  })

  test('no feature has all-unknown support', () => {
    for (const feature of features) {
      expect(
        Object.values(initial.support[feature.id] ?? {}).some(
          value => typeof value === 'string' && value !== 'unknown'
        ),
        feature.id
      ).toBe(true)
    }
  })

  test('rejects a degraded state with an empty release list', () => {
    const degraded = structuredClone(initial)
    degraded.releasesByBrowser.safari_ios = []

    expect(() =>
      assertInitialCompatibilityComplete(degraded, features)
    ).toThrow(/safari_ios/)
  })

  test('uses valid support levels and status shapes', () => {
    for (const [featureId, support] of Object.entries(initial.support)) {
      for (const browser of [
        'chrome',
        'chrome_android',
        'firefox',
        'firefox_android',
        'safari',
        'safari_ios'
      ] as const) {
        expect(
          SUPPORT_LEVELS,
          `${featureId} ${browser}`
        ).toContain(support[browser])
      }
    }
  })

  test('only publishes MDN URLs for catalog features', () => {
    const ids = new Set(features.map(feature => feature.id))
    for (const id of Object.keys(initial.mdnUrls)) {
      expect(ids.has(id), id).toBe(true)
    }
  })
})
