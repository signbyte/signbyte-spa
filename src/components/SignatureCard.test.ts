import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { i18n } from '@/i18n'
import SignatureCard from './SignatureCard.vue'

describe('SignatureCard', () => {
  it("wraps a signer's and an organisation's long name instead of cutting it", () => {
    const signer = 'Anna Marija Kalniņa-Bērziņa-Ozoliņa'
    const organization = 'Sabiedrība ar ierobežotu atbildību "Ļoti garš uzņēmuma nosaukums"'
    const w = mount(SignatureCard, {
      props: { signature: { verdict: 'TOTAL_PASSED', signer, organization } },
      global: { plugins: [i18n] },
    })

    for (const name of [signer, organization]) {
      const line = w.findAll('p').find((p) => p.text() === name)!
      expect(line.classes()).not.toContain('truncate')
      expect(line.classes()).toContain('wrap-anywhere')
    }
  })
})
