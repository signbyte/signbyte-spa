import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { api, toApiError } from '@/lib/api'
import NewSigningView from './NewSigningView.vue'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn(), postForm: vi.fn(), del: vi.fn(), download: vi.fn() },
  }
})

// The labels of the review preview's download link for an opened draft.
async function reviewLinks(meta: Record<string, unknown>) {
  vi.mocked(api.get).mockImplementation(async (path: string) =>
    path.includes('/preview') ? { documentId: 'doc-1', renderable: false } : { id: 'doc-1', ...meta },
  )
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/sign/new', name: 'sign-new', component: NewSigningView }],
  })
  await router.push('/sign/new?doc=doc-1')
  await router.isReady()
  const w = mount(NewSigningView, {
    global: {
      plugins: [pinia, router, i18n],
      stubs: { AppShell: { template: '<div><slot /></div>' }, SigningStepper: true },
    },
  })
  await flushPromises()

  return w.findAll('button').map((b) => b.text()).filter((s) => s.startsWith('Download the original'))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('NewSigningView — the original of an opened draft', () => {
  const inner = [{ name: 'a.txt', mediaType: 'text/plain' }]

  it.each([
    ['a text file', { filename: 'a.txt', mime: 'text/plain' }, 'Download the original (without signatures)'],
    ['a PDF, which may carry signatures', { filename: 'a.pdf', mime: 'application/pdf' }, 'Download the original'],
    [
      'a file of a signed container',
      { filename: 'a.asice', mime: 'application/vnd.etsi.asic-e+zip', status: 'signed', hasSignatures: true, innerFiles: inner },
      'Download the original',
    ],
  ])('%s', async (_, meta, label) => {
    expect(await reviewLinks(meta)).toEqual([label])
  })
})

// An opened draft is sent for the person's own signature and the send is refused.
async function refusedSend(code: string) {
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path.includes('/preview')) return { documentId: 'doc-1', renderable: false }
    if (path.startsWith('/envelopes')) return { envelopes: [] }

    return { id: 'doc-1', filename: 'a.pdf', mime: 'application/pdf' }
  })
  vi.mocked(api.post).mockImplementation(async (path: string) => {
    if (path.endsWith('/send')) throw toApiError(409, { code })

    return { id: 'env-1', status: 'draft', version: 1, slotIds: ['slot-1'] }
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/sign/new', name: 'sign-new', component: NewSigningView },
      { path: '/documents/:id', name: 'document-hub', component: { template: '<div />' } },
    ],
  })
  await router.push('/sign/new?doc=doc-1')
  await router.isReady()
  const w = mount(NewSigningView, {
    global: {
      plugins: [pinia, router, i18n],
      stubs: { AppShell: { template: '<div><slot /></div>' }, SigningStepper: true },
    },
  })
  await flushPromises()
  const press = async (label: string) => {
    await w.findAll('button').find((b) => b.text() === label)!.trigger('click')
    await flushPromises()
  }
  await press('Looks correct — continue')
  await press('Continue to sign')

  return w
}

// An opened bundle of two files, back on the files step; every change to it is refused.
async function refusedChange(code: string) {
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path.includes('/preview')) return { documentId: 'doc-1', renderable: false }
    if (path === '/documents') return { documents: [] }

    return {
      id: 'doc-1',
      filename: 'a.asice',
      mime: 'application/vnd.etsi.asic-e+zip',
      innerFiles: [
        { name: 'a.txt', mediaType: 'text/plain' },
        { name: 'b.txt', mediaType: 'text/plain' },
      ],
    }
  })
  vi.mocked(api.post).mockImplementation(async () => {
    throw toApiError(409, { code })
  })
  vi.mocked(api.postForm).mockResolvedValue({ id: 'new-1' })
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/sign/new', name: 'sign-new', component: NewSigningView },
      { path: '/documents/:id', name: 'document-hub', component: { template: '<div />' } },
    ],
  })
  await router.push('/sign/new?doc=doc-1')
  await router.isReady()
  const w = mount(NewSigningView, {
    global: {
      plugins: [pinia, router, i18n],
      stubs: { AppShell: { template: '<div><slot /></div>' }, SigningStepper: true },
    },
  })
  await flushPromises()
  await w.findAll('button').find((b) => b.text() === 'Back')!.trigger('click')
  const names = () => w.findAll('li[role="option"] span.font-semibold').map((s) => s.text())

  return { w, names }
}

describe('NewSigningView — a refused change to the files', () => {
  const changes = {
    removing: async (w: Awaited<ReturnType<typeof refusedChange>>['w']) => {
      await w.find('button[aria-label="Remove file"]').trigger('click')
    },
    reordering: async (w: Awaited<ReturnType<typeof refusedChange>>['w']) => {
      await w.findAll('li[role="option"]')[0].trigger('keydown', { key: 'ArrowDown', altKey: true })
    },
    adding: async (w: Awaited<ReturnType<typeof refusedChange>>['w']) => {
      const input = w.find('input[type="file"]')
      Object.defineProperty(input.element, 'files', {
        value: [new File(['c'], 'c.txt', { type: 'text/plain' })],
        configurable: true,
      })
      await input.trigger('change')
    },
  }

  it.each(['removing', 'reordering', 'adding'] as const)(
    '%s while the document is out for signing says so and keeps the files',
    async (change) => {
      const { w, names } = await refusedChange('err:document:outForSigning')

      await changes[change](w)
      await flushPromises()

      const alert = w.get('[role="alert"]')
      expect(alert.text()).toContain('This document is already out for signing.')
      expect(alert.get('a').attributes('href')).toBe('/documents/doc-1')
      expect(names()).toEqual(['a.txt', 'b.txt'])
    },
  )

  it.each(['removing', 'reordering'] as const)(
    '%s that fails for another reason says so and keeps the files',
    async (change) => {
      const { w, names } = await refusedChange('err:internal:error')

      await changes[change](w)
      await flushPromises()

      const alert = w.get('[role="alert"]')
      expect(alert.text()).toBe('Something went wrong. Please try again.')
      expect(names()).toEqual(['a.txt', 'b.txt'])
    },
  )
})

describe('NewSigningView — a refused send', () => {
  it('says the document is already out for signing and leads to its page', async () => {
    const w = await refusedSend('err:document:inAnotherSigning')

    const alert = w.get('[role="alert"]')
    expect(alert.text()).toContain(
      'This document is already out for signing. You can send it again when that signing ends or is cancelled.',
    )
    expect(alert.get('a').text()).toBe('Open the document')
    expect(alert.get('a').attributes('href')).toBe('/documents/doc-1')
    // The person stays on the step, with what they entered.
    expect(w.findAll('button').some((b) => b.text() === 'Continue to sign')).toBe(true)
  })

  it('any other failure reads as before, with no link', async () => {
    const w = await refusedSend('err:internal:error')

    const alert = w.get('[role="alert"]')
    expect(alert.text()).toBe('The envelope could not be sent. Please try again.')
    expect(alert.find('a').exists()).toBe(false)
  })
})

// An opened draft, on the step where a co-signer is invited. Codes are made of repeated
// digits at run time: nothing here may look like a person's code.
async function inviting() {
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path.includes('/preview')) return { documentId: 'doc-1', renderable: false }
    if (path.startsWith('/envelopes')) return { envelopes: [] }

    return { id: 'doc-1', filename: 'a.pdf', mime: 'application/pdf' }
  })
  vi.mocked(api.post).mockResolvedValue({ id: 'env-1', status: 'draft', version: 1, slotIds: ['slot-1', 'slot-2'] })
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/sign/new', name: 'sign-new', component: NewSigningView },
      { path: '/documents/:id', name: 'document-hub', component: { template: '<div />' } },
      { path: '/:rest(.*)*', component: { template: '<div />' } },
    ],
  })
  await router.push('/sign/new?doc=doc-1')
  await router.isReady()
  const w = mount(NewSigningView, {
    global: {
      plugins: [pinia, router, i18n],
      stubs: { AppShell: { template: '<div><slot /></div>' }, SigningStepper: true },
    },
  })
  await flushPromises()
  const press = async (label: string) => {
    await w.findAll('button').find((b) => b.text() === label)!.trigger('click')
    await flushPromises()
  }
  await press('Looks correct — continue')
  await press('Add a co-signer')
  const field = w.get<HTMLInputElement>('#cosigner')
  const country = w.get<HTMLSelectElement>('select')

  return {
    w,
    field,
    country,
    type: async (code: string) => {
      await field.setValue(code)
      await field.trigger('blur')
    },
    // The co-signer's place in the signing, as it is sent.
    sent: async () => {
      await press('Continue')
      await press('Send for signing')
      const made = vi.mocked(api.post).mock.calls.find(([path]) => path === '/envelopes')

      return (made?.[1] as { slots: { identityRef?: string; country?: string }[] }).slots[1]
    },
  }
}

describe('NewSigningView — the co-signer’s code keeps the country it names', () => {
  const digits = '3'.repeat(11)

  it('moves the choice to the country of a cross-border code', async () => {
    const { field, country, type, sent } = await inviting()

    await type(`EE/LV/${digits}`)

    expect(country.element.value).toBe('EE')
    expect(field.element.value).toBe(digits)
    expect(await sent()).toMatchObject({ identityRef: digits, country: 'EE' })
  })

  it('keeps a country the list does not offer in the field', async () => {
    const { w, field, country, type, sent } = await inviting()

    await type(`PNOGB-${digits}`)

    expect(country.element.value).toBe('LV')
    expect(field.element.value).toBe(`PNOGB-${digits}`)
    expect(w.find('#cosigner-error').exists()).toBe(false)
    expect(await sent()).toMatchObject({ identityRef: `PNOGB-${digits}`, country: 'LV' })
  })

  it.each([`PNOGB-${digits}`, `PNOIT-ABCDEF${'3'.repeat(10)}`])(
    'stays the same person when the field is left a second time: %s',
    async (code) => {
      const { w, field, type } = await inviting()

      await type(code)
      await field.trigger('blur')

      expect(field.element.value).toBe(code)
      expect(w.find('#cosigner-error').exists()).toBe(false)
    },
  )

  it('follows a full code of an offered country, and leaves plain digits to the choice', async () => {
    const { field, country, type } = await inviting()

    await type(`PNOEE-${digits}`)
    expect([country.element.value, field.element.value]).toEqual(['EE', digits])

    await country.setValue('LV')
    expect([country.element.value, field.element.value]).toEqual(['LV', `${'3'.repeat(6)}-${'3'.repeat(5)}`])
  })

  it.each([
    ['PNOEE-123', 'An Estonian personal code has 11 digits — this one has 3.'],
    ['LT/LV/12A', 'A Lithuanian personal code is written in digits only.'],
    ['123', 'A Latvian personal code has 11 digits — this one has 3.'],
  ])('explains a refusal of %s by the code’s own country', async (typed, sentence) => {
    const { w, type } = await inviting()

    await type(typed)

    expect(w.get('#cosigner-error').text()).toBe(sentence)
  })
})
