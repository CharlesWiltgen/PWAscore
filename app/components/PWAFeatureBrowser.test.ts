import { describe, expect, test } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import PWAFeatureBrowser from './PWAFeatureBrowser.vue'
import PWAFeatureBrowserOptions from './PWAFeatureBrowserOptions.vue'

describe('PWAFeatureBrowser expand-all interaction', () => {
  test('revealing experimental features keeps the expanded state', async () => {
    const wrapper = await mountSuspended(PWAFeatureBrowser, {
      // The standalone test mount has no Nuxt UI TooltipProvider; the tooltip
      // wrapper is irrelevant to this state interaction.
      global: {
        stubs: {
          UTooltip: { template: '<slot />' }
        }
      }
    })
    const options = wrapper.findComponent(PWAFeatureBrowserOptions)

    await options.vm.$emit('expandAll')

    const categoryTrigger = () =>
      wrapper
        .findAll('button')
        .find(button => button.text().includes('Background Sync'))

    // Background Sync is entirely experimental, so it is disabled and closed
    // while experimental features are hidden.
    expect(categoryTrigger()).toBeTruthy()
    expect(categoryTrigger()?.attributes('disabled')).toBeDefined()

    await options.vm.$emit('toggleShowExperimental')
    await wrapper.vm.$nextTick()

    // Revealing it must also open it, because Expand All was active.
    expect(categoryTrigger()?.attributes('disabled')).toBeUndefined()
    expect(categoryTrigger()?.attributes('aria-expanded')).toBe('true')
  })
})
