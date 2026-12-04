import { describe, expect, test } from 'vitest'
import aboutEn from './about.en'
import aboutFr from './about.fr'
import pwaFeaturesData from '../../app/data/pwa-features.json'
import { validatePWAFeatures } from '../../app/data/pwa-features.schema'

const featureCount = validatePWAFeatures(pwaFeaturesData)
  .flatMap(group =>
    group.categories.flatMap(category => category.features)
  ).length

describe('About copy', () => {
  test('states the current catalog feature count in both locales', () => {
    expect(aboutEn).toContain(`${featureCount} PWA features`)
    expect(aboutFr).toContain(`${featureCount} fonctionnalités PWA`)
  })

  test('describes desktop as available', () => {
    expect(aboutEn).toContain('mobile and desktop browsers')
    expect(aboutFr).toContain('mobiles et de bureau')
  })

  test('does not reintroduce the stale claims', () => {
    expect(aboutEn).not.toContain('200+')
    expect(aboutFr).not.toContain('plus de 200')
    expect(aboutEn).not.toContain('soon, desktop')
    expect(aboutFr).not.toContain('bientôt de bureau')
  })
})
