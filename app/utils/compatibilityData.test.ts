import { describe, expect, test } from 'vitest'
import {
  CACHE_VERSION,
  CANIUSE_PIN,
  CANIUSE_SNAPSHOT_URL,
  CANIUSE_URL,
  LIVE_CANIUSE_URL,
  MDN_BCD_CACHE_VERSION,
  MDN_BCD_SNAPSHOT_URL,
  MDN_BCD_URL,
  MDN_BCD_VERSION
} from './compatibilityData'

describe('compatibility data pins', () => {
  test('the build input is pinned to an immutable caniuse commit', () => {
    expect(CANIUSE_PIN).toMatch(/^[0-9a-f]{40}$/)
    expect(CANIUSE_URL).toContain(`/${CANIUSE_PIN}/`)
    expect(CANIUSE_URL).not.toContain('refs/heads/main')
  })

  test('the weekly live guard uses the mutable branch', () => {
    expect(LIVE_CANIUSE_URL).toContain('refs/heads/main')
    expect(LIVE_CANIUSE_URL).not.toBe(CANIUSE_URL)
  })

  test('snapshot filenames carry the pinned input and cache versions', () => {
    expect(CANIUSE_SNAPSHOT_URL).toContain(CACHE_VERSION)
    expect(CANIUSE_SNAPSHOT_URL).toContain(CANIUSE_PIN.slice(0, 8))
    expect(MDN_BCD_SNAPSHOT_URL).toContain(MDN_BCD_VERSION)
    expect(MDN_BCD_SNAPSHOT_URL).toContain(MDN_BCD_CACHE_VERSION)
    expect(MDN_BCD_URL).toContain(MDN_BCD_VERSION)
  })
})
