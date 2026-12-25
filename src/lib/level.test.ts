import { describe, it, expect } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { LEVEL_CODES, useLevelText } from './level'

// Every language file, so a new language or a missing word fails here.
const files = import.meta.glob('../i18n/locales/*.json', { eager: true, import: 'default' }) as Record<
  string,
  { level?: Record<string, string> }
>

// The helper as a component sees it, in one language.
function levelTextFor(path: string): (code?: string) => string {
  let text!: (code?: string) => string
  const Probe = defineComponent({
    setup() {
      text = useLevelText()

      return () => h('div')
    },
  })
  const i18n = createI18n({ legacy: false, locale: 'x', messages: { x: files[path] as Record<string, never> } })
  mount(Probe, { global: { plugins: [i18n] } })

  return text
}

describe('level words', () => {
  it('has the 14 codes and finds the language files', () => {
    expect(LEVEL_CODES).toHaveLength(14)
    expect(Object.keys(files).length).toBeGreaterThanOrEqual(2)
  })

  for (const path of Object.keys(files)) {
    it(`${path} has words for every code and for an unconfirmed one`, () => {
      const level: Record<string, string> = files[path].level ?? {}
      for (const code of LEVEL_CODES) expect(level[code], code).toBeTruthy()
      expect(level.notConfirmed).toContain('{words}')

      const text = levelTextFor(path)
      for (const code of LEVEL_CODES) {
        expect(text(code)).toBe(`${level[code]} · ${code}`)
        const unconfirmed = `INDETERMINATE_${code}`
        const words = code === 'NA' ? level.NA : level.notConfirmed.replace('{words}', level[code])
        expect(text(unconfirmed)).toBe(`${words} · ${unconfirmed}`)
      }
    })
  }

  it('reads the words with the code in both languages', () => {
    expect(levelTextFor('../i18n/locales/en.json')('INDETERMINATE_QESIG')).toBe(
      'Qualified signature (not confirmed) · INDETERMINATE_QESIG',
    )
    expect(levelTextFor('../i18n/locales/lv.json')('ADESIG_QC')).toBe(
      'Uzlabots paraksts ar kvalificētu sertifikātu · ADESIG_QC',
    )
  })

  it('shows a code or an old label without words as it is', () => {
    const text = levelTextFor('../i18n/locales/en.json')
    for (const other of ['SEAL', 'AdES', 'SOMETHING_NEW', 'INDETERMINATE_SOMETHING', 'INDETERMINATE_']) {
      expect(text(other)).toBe(other)
    }
    expect(text(undefined)).toBe('')
  })
})
