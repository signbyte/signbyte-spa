import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { api, toApiError } from '@/lib/api'
import { askCardState, readSigningCertificate, signDigest } from '@/lib/webeid'
import { useSessionStore } from '@/stores/session'
import SigningView from './SigningView.vue'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn(), postForm: vi.fn(), del: vi.fn(), download: vi.fn() },
  }
})
vi.mock('@/lib/webeid', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/webeid')>()
  return { ...actual, readSigningCertificate: vi.fn(), signDigest: vi.fn(), askCardState: vi.fn(async () => 'unknown') }
})

async function mountMethodStep(loginMethod: string, permittedFlows: string[], locale: 'en' | 'lv') {
  i18n.global.locale.value = locale
  const pinia = createPinia()
  setActivePinia(pinia)
  useSessionStore().identity = {
    sub: 'user-1',
    name: 'Test Person',
    loa: 'high',
    loginMethod,
    permittedFlows,
    canEseal: null,
    seals: [],
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/envelopes/:id/slots/:slot/sign', name: 'sign', component: SigningView }],
  })
  await router.push('/envelopes/env-1/slots/slot-1/sign?doc=doc-1')
  await router.isReady()
  const w = mount(SigningView, {
    global: {
      plugins: [pinia, router, i18n],
      stubs: { AppShell: { template: '<div><slot /></div>' }, SigningStepper: true },
    },
  })
  await flushPromises()

  return w
}

// The method step as the person sees it: one card per flow the session may sign
// with, each read out of the rendered page (name, tag, description).
async function cardsFor(loginMethod: string, permittedFlows: string[], locale: 'en' | 'lv') {
  const w = await mountMethodStep(loginMethod, permittedFlows, locale)

  return w.findAll('[role="radio"]').map((card) => {
    const spans = card.findAll('span')
    return {
      name: spans.find((s) => s.classes().includes('font-semibold'))?.text() ?? '',
      tag: spans.find((s) => s.classes().includes('font-mono'))?.text() ?? '',
      desc: spans.find((s) => s.classes().includes('block'))?.text() ?? '',
      note: spans.find((s) => s.classes().includes('font-mono') && s.classes().includes('block'))?.text() ?? '',
    }
  })
}

describe('SigningView — the card state', () => {
  it('sits in the eID card option only, and asking again picks nothing', async () => {
    vi.mocked(askCardState).mockResolvedValueOnce('noProgram')
    const w = await mountMethodStep('webEid', ['webEid', 'cscEidPlugin'], 'en')
    const [card, csc] = w.findAll('[role="radio"]')

    const lines = w.findAll('[data-testid="card-state"]')
    expect(lines).toHaveLength(1)
    expect(card.element.parentElement?.contains(lines[0].element)).toBe(true)

    await csc.trigger('click')
    await lines[0].get('button').trigger('click')
    await flushPromises()
    expect(csc.attributes('aria-checked')).toBe('true')

    // The rest of the option's box picks it, as the button does.
    await lines[0].trigger('click')
    expect(card.attributes('aria-checked')).toBe('true')
  })
})

describe('SigningView — the CSC method cards', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
  })
  afterEach(() => {
    i18n.global.locale.value = 'en'
  })

  it('a Web eID login shows the eID card and a CSC API card carrying its description', async () => {
    const cards = await cardsFor('webEid', ['webEid', 'cscEidPlugin'], 'en')
    expect(cards.map((c) => c.name)).toEqual(['eID card', 'CSC API'])
    expect(cards[1].desc).toBe(cards[0].desc)
    expect(cards[1].tag).toBe(cards[0].tag)
    expect(cards[1].desc).toBe('Sign with the ID-card in your reader. You confirm with PIN 2.')
  })

  it('an eID Scan login shows eID Scan and a CSC API card carrying its description', async () => {
    const cards = await cardsFor('eidScan', ['eidScan', 'cscEidScan'], 'en')
    expect(cards.map((c) => c.name)).toEqual(['eID Scan', 'CSC API'])
    expect(cards[1].desc).toBe(cards[0].desc)
    expect(cards[1].tag).toBe(cards[0].tag)
  })

  it('draws the CSC API card in Latvian too, with the sibling card’s Latvian words', async () => {
    for (const [login, flows] of [
      ['webEid', ['webEid', 'cscEidPlugin']],
      ['eidScan', ['eidScan', 'cscEidScan']],
    ] as const) {
      const cards = await cardsFor(login, [...flows], 'lv')
      expect(cards[1].name).toBe('CSC API')
      expect(cards[1].desc).toBe(cards[0].desc)
      expect(cards[1].desc).not.toBe('')
      expect(cards[1].desc).not.toContain('signing.')
    }
  })

  it('the card-reader CSC card says what it needs on this computer, in both languages, and no other card does', async () => {
    const en = await cardsFor('webEid', ['webEid', 'cscEidPlugin'], 'en')
    expect(en[1].note).toBe('Needs eParakstītājs on this computer. A second PIN window may appear.')
    expect(en[0].note).toBe('')
    const lv = await cardsFor('webEid', ['webEid', 'cscEidPlugin'], 'lv')
    expect(lv[1].note).toBe('Šajā datorā vajadzīgs eParakstītājs. Var parādīties otrs PIN logs.')
    const scan = await cardsFor('eidScan', ['eidScan', 'cscEidScan'], 'en')
    expect(scan.map((c) => c.note)).toEqual(['', ''])
  })

  it('an eParaksts Mobile login shows no CSC card', async () => {
    const cards = await cardsFor('eparakstsMobile', ['eparakstsMobile', 'eparakstsMobileEseal'], 'en')
    expect(cards.map((c) => c.name)).not.toContain('CSC API')
  })

  it('no card falls back to a raw message key', async () => {
    for (const locale of ['en', 'lv'] as const) {
      const cards = await cardsFor('webEid', ['webEid', 'cscEidPlugin', 'eidScan', 'cscEidScan'], locale)
      for (const c of cards) {
        for (const text of [c.name, c.tag, c.desc]) {
          expect(text).not.toBe('')
          expect(text).not.toMatch(/^signing\./)
        }
      }
    }
  })
})

// A card signing that began a job holds the document for the other signers: until the
// signature is submitted, a failure has to say so to the service.
describe('SigningView — a card signing that ends before the signature is sent', () => {
  // What the service answers in one test; anything left out succeeds.
  let digests: { documentId: string; digest: string }[] = []
  let submit: () => unknown = () => ({})
  let poll: () => unknown = () => ({})

  const posted = (suffix: string) =>
    vi
      .mocked(api.post)
      .mock.calls.map((c) => c[0])
      .filter((path) => path.endsWith(suffix))

  async function sign() {
    const pinia = createPinia()
    setActivePinia(pinia)
    useSessionStore().identity = {
      sub: 'user-1',
      name: 'Test Person',
      loa: 'high',
      loginMethod: 'webEid',
      permittedFlows: ['webEid'],
      canEseal: null,
      seals: [],
    }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/envelopes/:id/slots/:slot/sign', name: 'sign', component: SigningView }],
    })
    await router.push('/envelopes/env-1/slots/slot-1/sign?doc=doc-1')
    await router.isReady()
    const w = mount(SigningView, {
      global: {
        plugins: [pinia, router, i18n],
        stubs: { AppShell: { template: '<div><slot /></div>' }, SigningStepper: true },
      },
    })
    await flushPromises()

    return w
  }

  beforeEach(() => {
    vi.resetAllMocks()
    digests = [{ documentId: 'doc-1', digest: 'ZA==' }]
    submit = () => ({ jobId: 'job-1', state: 'SIGNING' })
    poll = () => ({ jobId: 'job-1', state: 'FAILED' })
    vi.mocked(readSigningCertificate).mockResolvedValue('cert')
    vi.mocked(signDigest).mockResolvedValue('signature')
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path.startsWith('/signings/')) return poll()

      return path.startsWith('/envelopes/') ? { envelope: { id: 'env-1' }, slots: [], documents: [] } : {}
    })
    vi.mocked(api.post).mockImplementation(async (path: string) => {
      if (path.endsWith('/sign')) return { jobId: 'job-1', state: 'SIGNING', documents: digests }
      if (path.endsWith('/client-signature')) return submit()

      return {}
    })
  })

  it.each(['ERR_WEBEID_USER_CANCELLED', 'ERR_WEBEID_USER_TIMEOUT', 'ERR_WEBEID_NATIVE_FATAL'])(
    'abandons the job once when the card step fails (%s)',
    async (code) => {
      vi.mocked(signDigest).mockRejectedValue(Object.assign(new Error(code), { code }))
      await sign()

      expect(posted('/abandon')).toEqual(['/signings/job-1/abandon'])
      expect(posted('/client-signature')).toEqual([])
    },
  )

  it('abandons the job when a later document of it fails on the card', async () => {
    digests = [
      { documentId: 'doc-1', digest: 'ZA==' },
      { documentId: 'doc-2', digest: 'ZQ==' },
    ]
    vi.mocked(signDigest).mockResolvedValueOnce('signature').mockRejectedValueOnce(new Error('card removed'))
    await sign()

    expect(posted('/abandon')).toEqual(['/signings/job-1/abandon'])
    expect(posted('/client-signature')).toEqual([])
  })

  it('abandons a job that has no digest to sign', async () => {
    digests = []
    await sign()

    expect(posted('/abandon')).toEqual(['/signings/job-1/abandon'])
  })

  it('abandons nothing when the card cannot be read, as no job has begun', async () => {
    vi.mocked(readSigningCertificate).mockRejectedValue(new Error('no card'))
    await sign()

    expect(posted('/sign')).toEqual([])
    expect(posted('/abandon')).toEqual([])
  })

  it('does not abandon when sending the signature fails: it may have arrived', async () => {
    submit = () => {
      throw toApiError(502, {})
    }
    await sign()

    expect(posted('/client-signature')).toHaveLength(1)
    expect(posted('/abandon')).toEqual([])
  })

  it.each([
    [
      'the status cannot be read',
      () => {
        throw toApiError(502, {})
      },
    ],
    ['the job has failed', () => ({ jobId: 'job-1', state: 'FAILED' })],
  ])('does not abandon after the signature is sent, when %s', async (_, answer) => {
    poll = answer
    await sign()

    expect(posted('/client-signature')).toHaveLength(1)
    expect(vi.mocked(api.get).mock.calls.some((c) => c[0].startsWith('/signings/job-1/status'))).toBe(true)
    expect(posted('/abandon')).toEqual([])
  })
})
