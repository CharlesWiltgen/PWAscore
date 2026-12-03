import type { BrowserId } from './useBrowserSupport'

export const BROWSER_IDS: BrowserId[] = [
  'chrome_android',
  'firefox_android',
  'safari_ios',
  'chrome',
  'firefox',
  'safari'
]

export const BRAND_BY_BROWSER: Record<
  BrowserId,
  'chrome' | 'firefox' | 'safari'
> = {
  chrome: 'chrome',
  chrome_android: 'chrome',
  firefox: 'firefox',
  firefox_android: 'firefox',
  safari: 'safari',
  safari_ios: 'safari'
}
