import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { api, toApiError } from '@/lib/api'
import { readSigningCertificate, signDigest } from '@/lib/webeid'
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
  return { ...actual, readSigningCertificate: vi.fn(), signDigest: vi.fn() }
})

// What the signing job and the envelope answer in one test.
let status: Record<string, unknown> = {}
let slots: Record<string, unknown>[] = []
let envelopeStatus = 'in_progress'

function answer(path: string): unknown {
  if (path.startsWith('/signings/')) return status
  if (path.startsWith('/signatures/')) return { verdict: 'TOTAL_PASSED', pass: true, level: 'QESIG' }
  if (path.startsWith('/envelopes/')) {
    return { envelope: { id: 'env-1', status: envelopeStatus, version: 1 }, slots, documents: [] }
  }

  return {}
}

async function open(query: string, locale: 'en' | 'lv') {
  i18n.global.locale.value = locale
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
  await router.push(`/envelopes/env-1/slots/slot-1/sign?doc=doc-1${query}`)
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
  vi.clearAllMocks()
  status = {}
  slots = []
  envelopeStatus = 'in_progress'
  vi.mocked(api.get).mockImplementation(async (path: string) => answer(path))
})
afterEach(() => {
  vi.useRealTimers()
  i18n.global.locale.value = 'en'
})

describe('SigningView — why a signing failed', () => {
  async function failed(error: unknown, locale: 'en' | 'lv' = 'en') {
    status = { jobId: 'job-1', state: 'FAILED', error }

    return open('&job=job-1', locale)
  }

  it.each([
    ['en', 'The certificate has no access to the timestamp service. Trying again will not help.'],
    ['lv', 'Sertifikātam nav piekļuves laika zīmoga pakalpojumam. Atkārtots mēģinājums nepalīdzēs.'],
  ] as const)('a certificate without timestamp access offers no retry (%s)', async (locale, sentence) => {
    const w = await failed({ code: 'err:signing:timestampNotAuthorised', providerMessage: 'no <b>access</b>' }, locale)

    expect(w.text()).toContain(sentence)
    // Their words, as text: never read as markup.
    expect(w.get('[data-testid="provider-message"]').text()).toBe('LVRTC: no <b>access</b>')
    expect(w.find('[data-testid="provider-message"] b').exists()).toBe(false)
    expect(w.find('[data-testid="retry-failed"]').exists()).toBe(false)
    expect(w.findAll('button')).toHaveLength(1)
  })

  it.each([
    ['en', 'LVRTC refused the signature. The document has not changed.'],
    ['lv', 'LVRTC parakstu nepieņēma. Dokuments nav mainīts.'],
  ] as const)('a refusal says so and may be tried again (%s)', async (locale, sentence) => {
    const w = await failed({ code: 'err:signing:providerRefused', providerMessage: '' }, locale)

    expect(w.text()).toContain(sentence)
    expect(w.find('[data-testid="provider-message"]').exists()).toBe(false)
    expect(w.find('[data-testid="retry-failed"]').exists()).toBe(true)
  })

  it.each([
    [{ code: 'err:upstream:unavailable' }],
    [{ code: 'err:signing:failed' }],
    [undefined],
  ])('anything else keeps the general sentence (%j)', async (error) => {
    const w = await failed(error)

    expect(w.text()).toContain('Signing failed. Please try again.')
    expect(w.find('[data-testid="retry-failed"]').exists()).toBe(true)
  })
})

describe('SigningView — a signing that ended while the signer confirmed', () => {
  it.each([
    ['err:signing:envelopeCancelled', 'en', 'The sender cancelled this signing while you were confirming. Your signature was not added.'],
    ['err:signing:envelopeCancelled', 'lv', 'Sūtītājs atcēla parakstīšanu, kamēr jūs apstiprinājāt. Jūsu paraksts netika pievienots.'],
    ['err:signing:envelopeDeclined', 'en', 'One of the signers declined while you were confirming. Your signature was not added.'],
    ['err:signing:envelopeDeclined', 'lv', 'Kāds no parakstītājiem atteicās parakstīt, kamēr jūs apstiprinājāt. Jūsu paraksts netika pievienots.'],
    ['err:signing:envelopeExpired', 'en', 'The time to sign ran out while you were confirming. Your signature was not added.'],
    ['err:signing:envelopeExpired', 'lv', 'Parakstīšanas termiņš beidzās, kamēr jūs apstiprinājāt. Jūsu paraksts netika pievienots.'],
    ['err:signing:slotSigned', 'en', 'This signature has already been added.'],
    ['err:signing:slotSigned', 'lv', 'Šis paraksts jau ir pievienots.'],
  ] as const)('%s says what happened and offers no retry (%s)', async (code, locale, sentence) => {
    status = { jobId: 'job-1', state: 'FAILED', error: { code, providerMessage: '' } }
    const w = await open('&job=job-1', locale)

    expect(w.text()).toContain(sentence)
    expect(w.find('[data-testid="retry-failed"]').exists()).toBe(false)
    expect(w.findAll('button')).toHaveLength(1)
    // Nothing is begun again on its own.
    expect(api.post).not.toHaveBeenCalled()
  })
})

describe('SigningView — a card that does not answer', () => {
  function cardFails(code: string) {
    vi.mocked(readSigningCertificate).mockRejectedValue(Object.assign(new Error(code), { code }))
  }

  it.each([
    ['en', 'The eID program did not answer in time. It may still be starting. Try again.'],
    ['lv', 'eID programma neatbildēja laikā. Iespējams, tā vēl tikai palaižas. Mēģiniet vēlreiz.'],
  ] as const)('a slow eID program is not reported as missing, and Try again repeats the step (%s)', async (locale, sentence) => {
    cardFails('ERR_WEBEID_NATIVE_UNAVAILABLE')
    const w = await open('', locale)

    expect(w.text()).toContain(sentence)
    expect(readSigningCertificate).toHaveBeenCalledTimes(1)

    await w.get('[data-testid="retry-failed"]').trigger('click')
    await flushPromises()

    expect(readSigningCertificate).toHaveBeenCalledTimes(2)
  })

  it('two presses of Try again release the first job once and begin one more', async () => {
    let release = () => {}
    let begun = 0
    vi.mocked(api.post).mockImplementation(async (path: string) => {
      if (path.endsWith('/abandon')) return new Promise<void>((done) => (release = done))
      if (path.endsWith('/sign')) {
        begun++

        return { jobId: `job-${begun}`, state: 'SIGNING', documents: [{ documentId: 'doc-1', digest: 'ZA==' }] }
      }

      return {}
    })
    vi.mocked(readSigningCertificate).mockResolvedValue('cert')
    // The second attempt stays at the PIN: its job is not to be released.
    vi.mocked(signDigest)
      .mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'ERR_WEBEID_NATIVE_FATAL' }))
      .mockReturnValue(new Promise(() => {}))
    const w = await open('', 'en')

    const retry = w.get('[data-testid="retry-failed"]')
    await retry.trigger('click')
    // The button is gone while the first job is released.
    expect(w.find('[data-testid="retry-failed"]').exists()).toBe(false)
    await retry.trigger('click')
    // No new job until the first one is released.
    await flushPromises()
    expect(begun).toBe(1)
    release()
    await flushPromises()

    const abandons = vi.mocked(api.post).mock.calls.filter((c) => c[0].endsWith('/abandon'))
    expect(abandons.map((c) => c[0])).toEqual(['/signings/job-1/abandon'])
    expect(begun).toBe(2)
  })

  it('a missing extension keeps the install card', async () => {
    cardFails('ERR_WEBEID_EXTENSION_UNAVAILABLE')
    const w = await open('', 'en')

    expect(w.text()).not.toContain('did not answer in time')
    expect(w.find('[data-testid="retry-failed"]').exists()).toBe(false)
    expect(w.find(`a[href*="web-eid"]`).exists()).toBe(true)
  })
})

describe('SigningView — the signed file', () => {
  async function completed(other: Record<string, unknown>, locale: 'en' | 'lv') {
    vi.useFakeTimers()
    status = { jobId: 'job-1', state: 'COMPLETED', containerId: 'cont-1', signatureId: 's1' }
    slots = [
      { id: 'slot-1', orderIndex: 0, status: 'signed' },
      { id: 'slot-2', orderIndex: 1, ...other },
    ]
    const w = await open('&job=job-1', locale)
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()

    return w
  }
  const downloadButton = (w: Awaited<ReturnType<typeof completed>>, label: string) =>
    w.findAll('button').find((b) => b.text() === label)

  it.each([
    ['en', 'The signed file can be downloaded once everyone has signed.', 'Download signed document'],
    ['lv', 'Parakstīto failu varēs lejupielādēt, kad būs parakstījuši visi.', 'Lejupielādēt parakstīto dokumentu'],
  ] as const)('is not offered while others still have to sign (%s)', async (locale, why, label) => {
    const w = await completed({}, locale)

    expect(w.text()).toContain(why)
    expect(downloadButton(w, label)).toBeUndefined()
  })

  it.each(['declined', 'cancelled', 'expired', 'completed'])('is offered when the envelope is %s', async (ended) => {
    envelopeStatus = ended
    const w = await completed({}, 'en')

    expect(w.find('[data-testid="waits-for-others"]').exists()).toBe(false)
    expect(downloadButton(w, 'Download signed document')).toBeDefined()
  })

  it('reads the envelope again once the signature has landed, and names the level', async () => {
    const w = await completed({ status: 'signed' }, 'en')

    const reads = vi.mocked(api.get).mock.calls.filter((c) => c[0] === '/envelopes/env-1')
    expect(reads.length).toBeGreaterThanOrEqual(2)
    expect(w.text()).toContain('Qualified signature · QESIG')
  })

  it('is offered once everyone has signed, and a frozen answer says why', async () => {
    vi.mocked(api.download).mockRejectedValue(toApiError(409, { code: 'err:document:resultFrozen' }))
    const w = await completed({ status: 'signed' }, 'en')

    expect(w.find('[data-testid="waits-for-others"]').exists()).toBe(false)
    await downloadButton(w, 'Download signed document')!.trigger('click')
    await flushPromises()

    expect(w.text()).toContain('The signed file can be downloaded once everyone has signed.')
  })
})
