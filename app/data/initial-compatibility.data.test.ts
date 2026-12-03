import { describe, expect, test } from 'vitest'
import initialCompatibilityData from './initial-compatibility.json'
import pwaFeaturesData from './pwa-features.json'
import { validatePWAFeatures } from './pwa-features.schema'
import { validateInitialCompatibility } from './initial-compatibility.schema'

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
