import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

const readLocale = (file: string) =>
  JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')).site

const en = readLocale('./en.json')
const fr = readLocale('./fr.json')

describe('site metadata', () => {
  test('describes both mobile and desktop browsers in English', () => {
    expect(en.description).toContain('mobile and desktop browsers')
    expect(en.ogImageAlt).toContain('mobile and desktop browsers')
  })

  test('describes both mobile and desktop browsers in French', () => {
    expect(fr.description).toContain('navigateurs mobiles et de bureau')
    expect(fr.ogImageAlt).toContain('navigateurs mobiles et de bureau')
  })

  test('does not retain the mobile-only descriptions', () => {
    expect(en.description).not.toContain('popular mobile browsers')
    expect(en.ogImageAlt).not.toContain('across mobile browsers')
    expect(fr.description).not.toContain('navigateurs mobiles populaires')
    expect(fr.ogImageAlt).not.toBe(
      'PWAscore - Comparez la prise en charge PWA entre navigateurs mobiles'
    )
  })
})
