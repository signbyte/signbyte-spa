import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { api, toApiError } from '@/lib/api'
import AuditTrail from '@/components/AuditTrail.vue'
import DocumentHubView from './DocumentHubView.vue'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn(), postForm: vi.fn(), del: vi.fn(), download: vi.fn() },
  }
})

// A signed PDF that already has an archive timestamp.
const CHAIN = {
  chainRootId: 'root-1',
  id: 'head-1',
  kind: 'pdf',
  status: 'signed',
  filename: 'lease.pdf',
  mime: 'application/pdf',
  size: 10,
  hasSignatures: true,
  platformSigned: true,
  preservationClass: 'preservation',
  retentionUntil: '2099-01-01T00:00:00Z',
  chainCreatedAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}
const ROOT = { id: 'root-1', filename: 'lease.pdf', mime: 'application/pdf', kind: 'source', status: 'received' }

const VALIDATION = {
  verdict: 'TOTAL_PASSED',
  pass: true,
  level: 'QESIG',
  maxValidityTime: '2031-06-17T10:00:00Z',
}

let chain: Record<string, unknown> = CHAIN
// The chain's source; null = it cannot be read.
let root: Record<string, unknown> | null = ROOT
let validationAnswer: Record<string, unknown> = VALIDATION

async function open(locale: 'en' | 'lv' = 'en') {
  i18n.global.locale.value = locale
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/documents/:id', name: 'document-hub', component: DocumentHubView }],
  })
  await router.push('/documents/head-1')
  await router.isReady()
  const w = mount(DocumentHubView, {
    global: { plugins: [pinia, router, i18n], stubs: { AppShell: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()

  return w
}

type Hub = Awaited<ReturnType<typeof open>>

const button = (w: Hub, label: string) => w.findAll('button').find((b) => b.text() === label)
const originalLinks = (w: Hub) => w.findAll('button').map((b) => b.text()).filter((s) => s.startsWith('Download the original'))
const FROZEN = 'Signing is in progress — the document becomes available for download once all parties have responded.'

async function addTimestamp(w: Hub) {
  await w.get('[data-testid="archive-timestamp"]').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  chain = CHAIN
  root = ROOT
  validationAnswer = VALIDATION
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path.endsWith('/chain')) return chain
    if (path.includes('/preview')) return { documentId: 'head-1', renderable: false, mime: 'application/pdf' }
    if (path.startsWith('/envelopes')) return { envelopes: [] }
    if (!root) throw toApiError(404, {})

    return root
  })
  vi.mocked(api.post).mockImplementation(async (path: string) => (path.includes('/validate') ? validationAnswer : {}))
})
afterEach(() => {
  i18n.global.locale.value = 'en'
})

describe('DocumentHubView — the archive timestamp', () => {
  it('stays offered on a document that already has one', async () => {
    const w = await open()

    const add = w.get('[data-testid="archive-timestamp"]')
    expect(add.text()).toBe('Add archive timestamp')
    expect(add.attributes('disabled')).toBeUndefined()
  })

  it.each([
    ['en', 'Signatures valid until'],
    ['lv', 'Paraksti derīgi līdz'],
  ] as const)('reads the validation again after it and says until when (%s)', async (locale, words) => {
    const w = await open(locale)
    await addTimestamp(w)

    expect(api.post).toHaveBeenCalledWith('/documents/head-1/validate?force=1', {})
    expect(w.get('[data-testid="valid-until"]').text()).toContain(words)
    expect(w.get('[data-testid="valid-until"]').text()).toContain('2031')
    expect(w.get('[data-testid="archive-timestamp"]').attributes('disabled')).toBeUndefined()
  })

  it('says the earliest of the signatures', async () => {
    validationAnswer = {
      ...VALIDATION,
      signatures: [{ maxValidityTime: '2035-06-17T10:00:00Z' }, { maxValidityTime: '2029-06-17T10:00:00Z' }],
    }
    const w = await open()
    await addTimestamp(w)

    expect(w.get('[data-testid="valid-until"]').text()).toContain('2029')
  })

  it.each([
    ['a signature gives none', { signatures: [{ maxValidityTime: '2035-06-17T10:00:00Z' }, {}] }],
    ['the validation did not pass', { pass: false, verdict: 'INDETERMINATE' }],
  ])('says no time when %s', async (_, other) => {
    validationAnswer = { ...VALIDATION, ...other }
    const w = await open()
    await addTimestamp(w)

    expect(w.text()).toContain(validationAnswer.verdict as string)
    expect(w.find('[data-testid="valid-until"]').exists()).toBe(false)
  })

  it('shows no earlier answer when the reading after a timestamp fails', async () => {
    const w = await open()
    await button(w, 'Validate signatures')!.trigger('click')
    await flushPromises()
    await w.get('button').trigger('click') // the report's way back
    expect(w.get('[data-testid="valid-until"]').text()).toContain('2031')

    vi.mocked(api.post).mockImplementation(async (path: string) => {
      if (path.includes('/validate')) throw toApiError(502, {})

      return {}
    })
    await addTimestamp(w)
    expect(w.text()).not.toContain('2031')

    // Asking again reaches the server: the answer of the old file is not held.
    vi.mocked(api.post).mockClear()
    await button(w, 'Validate signatures')!.trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/documents/head-1/validate', {})
    expect(w.text()).not.toContain('2031')
  })

  function refuses(status: number, body: Record<string, unknown>) {
    vi.mocked(api.post).mockRejectedValue(toApiError(status, body))
  }

  it.each([
    ['en', 'The archive timestamp could not be added. The document has not changed. Try again.'],
    ['lv', 'Arhīva laika zīmogu neizdevās pievienot. Dokuments nav mainīts. Mēģiniet vēlreiz.'],
  ] as const)("shows the provider's message as text under our sentence (%s)", async (locale, sentence) => {
    refuses(422, { code: 'err:signing:providerRefused', detail: 'Unable to <b>process</b>' })
    const w = await open(locale)
    await addTimestamp(w)

    expect(w.get('[role="alert"]').text()).toContain(sentence)
    expect(w.get('[data-testid="provider-message"]').text()).toBe('LVRTC: Unable to <b>process</b>')
    expect(w.find('[data-testid="provider-message"] b').exists()).toBe(false)
  })

  it('shows the sentence alone without a detail', async () => {
    refuses(422, { code: 'err:signing:providerRefused' })
    const w = await open()
    await addTimestamp(w)

    expect(w.get('[role="alert"]').text()).toBe('The archive timestamp could not be added. The document has not changed. Try again.')
    expect(w.find('[data-testid="provider-message"]').exists()).toBe(false)
  })

  it.each([
    ['en', 'The certificate has no access to the timestamp service. Trying again will not help.'],
    ['lv', 'Sertifikātam nav piekļuves laika zīmoga pakalpojumam. Atkārtots mēģinājums nepalīdzēs.'],
  ] as const)('does not ask to try again without timestamp access (%s)', async (locale, sentence) => {
    refuses(422, { code: 'err:signing:timestampNotAuthorised', detail: 'Forbidden' })
    const w = await open(locale)
    await addTimestamp(w)

    expect(w.get('[role="alert"]').text()).toContain(sentence)
    expect(w.get('[role="alert"]').text()).not.toContain('Try again.')
    expect(w.get('[role="alert"]').text()).not.toContain('Mēģiniet vēlreiz')
    expect(w.get('[data-testid="provider-message"]').text()).toBe('LVRTC: Forbidden')
  })

  it.each([
    ['err:document:headMoved', 'en', 'The document changed meanwhile. Reload the page and try again.'],
    ['err:document:chainAdvanced', 'lv', 'Dokuments pa to laiku ir mainījies. Pārlādējiet lapu un mēģiniet vēlreiz.'],
    ['err:document:notTheSameDocument', 'en', 'The timestamped file is not the same document, so it was not saved. The document has not changed.'],
    ['err:document:notTheSameDocument', 'lv', 'Fails ar laika zīmogu nav tas pats dokuments, tāpēc nav saglabāts. Dokuments nav mainīts.'],
  ] as const)('%s (%s)', async (code, locale, sentence) => {
    refuses(409, { code })
    const w = await open(locale)
    await addTimestamp(w)

    expect(w.get('[role="alert"]').text()).toBe(sentence)
  })
})

describe('DocumentHubView — the level', () => {
  it('reads as words with the code on the answer line and in the trail', async () => {
    chain = { ...CHAIN, preservationClass: 'b_lt' }
    const w = await open()
    await addTimestamp(w)

    expect(w.get('[role="status"]').text()).toContain('Qualified signature · QESIG')
    expect(w.findComponent(AuditTrail).text()).toContain('TOTAL_PASSED · Qualified signature · QESIG')
  })
})

describe('DocumentHubView — the original', () => {
  it("the preview's link gives the source, not the head", async () => {
    const w = await open()
    await button(w, 'Download the original')!.trigger('click')

    expect(api.download).toHaveBeenCalledWith('/documents/root-1/download')
  })

  it('says it is without signatures when nothing is signed', async () => {
    chain = { ...CHAIN, hasSignatures: false, platformSigned: false }
    const w = await open()

    expect(originalLinks(w)).toEqual(['Download the original (without signatures)'])
  })

  it('offers it while others still have to sign', async () => {
    chain = { ...CHAIN, resultFrozen: true }
    const w = await open()

    expect(originalLinks(w)).toHaveLength(1)
  })

  // A file nobody has signed yet: its own root and head, read once.
  const UNSIGNED = {
    chainRootId: 'head-1',
    kind: 'source',
    status: 'received',
    hasSignatures: false,
    platformSigned: false,
  }

  it('gives an unsigned source to an invited person while it is out for signing', async () => {
    chain = { ...CHAIN, ...UNSIGNED, resultFrozen: true }
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path.endsWith('/chain')) return chain
      if (path.includes('/preview')) return { documentId: 'head-1', renderable: false }
      if (path.startsWith('/envelopes/')) {
        return {
          envelope: { id: 'env-1', status: 'sent', owner: 'someone-else', version: 1 },
          slots: [{ id: 'slot-1', orderIndex: 0, status: 'pending', you: true }],
          documents: [],
        }
      }

      return { envelopes: [{ id: 'env-1' }] }
    })
    const w = await open()

    expect(button(w, 'Decline…')).toBeDefined() // the invited person's view
    await button(w, 'Download the original (without signatures)')!.trigger('click')
    expect(api.download).toHaveBeenCalledWith('/documents/head-1/download')
    expect(api.get).not.toHaveBeenCalledWith('/documents/head-1')
  })

  it.each([
    ['its own row is not a source', { chainRootId: 'head-1' }, ROOT],
    ['its own source is deleted', { ...UNSIGNED, status: 'expired' }, ROOT],
    ['the root is not a source', {}, { ...ROOT, kind: 'pdf' }],
    ['the source is deleted', {}, { ...ROOT, status: 'expired' }],
    ['the source cannot be read', {}, null],
  ])('has no link when %s', async (_, other, source) => {
    chain = { ...CHAIN, ...other }
    root = source
    const w = await open()

    expect(originalLinks(w)).toEqual([])
    expect(w.text()).not.toContain('Prefer to read it in full?')
    expect(w.text()).not.toContain(FROZEN)
  })

  it('says once why nothing can be downloaded while the result is frozen', async () => {
    chain = { ...CHAIN, chainRootId: 'head-1', resultFrozen: true }
    const w = await open()

    expect(originalLinks(w)).toEqual([])
    // Under the actions, where the head's download is.
    expect(w.text().split(FROZEN)).toHaveLength(2)
  })

  it.each([
    ['a.pdf', 'application/pdf', 'Download the original'],
    ['a.edoc', 'application/octet-stream', 'Download the original'],
    ['a.txt', 'text/plain', 'Download the original (without signatures)'],
  ])('an inner file %s (%s)', async (name, mediaType, label) => {
    chain = { ...CHAIN, kind: 'container', hasSignatures: false, platformSigned: false, innerFiles: [{ name, mediaType }] }
    const w = await open()

    expect(originalLinks(w)).toEqual([label])
  })

  it.each([
    ['signed', 'Download the original'],
    ['received', 'Download the original (without signatures)'],
  ])('a source that is %s', async (status, label) => {
    chain = { ...CHAIN, kind: 'container', innerFiles: [{ name: 'a.txt', mediaType: 'text/plain' }] }
    root = { ...ROOT, status, mime: 'application/vnd.etsi.asic-e+zip' }
    const w = await open()

    expect(originalLinks(w)).toEqual([label])
  })

  it('words a frozen download', async () => {
    vi.mocked(api.download).mockRejectedValue(toApiError(409, { code: 'err:document:resultFrozen' }))
    const w = await open()
    await button(w, 'Download the original')!.trigger('click')
    await flushPromises()

    expect(w.get('[role="alert"]').text()).toBe('The signed file can be downloaded once everyone has signed.')
  })
})

describe('DocumentHubView — what the page cannot show', () => {
  it.each([
    ['en', 'This document was not found. It may have been deleted, or you may not have access to it.'],
    ['lv', 'Šis dokuments nav atrasts. Iespējams, tas ir dzēsts, vai arī jums nav tam piekļuves.'],
  ] as const)('a missing document is said to be missing, with no "try again" (%s)', async (locale, words) => {
    vi.mocked(api.get).mockRejectedValue(toApiError(404, { code: 'err:document:notFound' }))

    const w = await open(locale)

    expect(w.get('[role="alert"] p').text()).toBe(words)
  })

  it('any other failure still asks to try again', async () => {
    vi.mocked(api.get).mockRejectedValue(toApiError(502, {}))

    const w = await open()

    expect(w.get('[role="alert"] p').text()).toBe('Something went wrong. Please try again.')
  })

  it('names the kind of a file, never its media type', async () => {
    const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    chain = { ...CHAIN, kind: 'source', filename: 'offer.docx', mime, hasSignatures: false, platformSigned: false }

    const w = await open()

    expect(w.text()).toContain('Word document')
    expect(w.text()).not.toContain(mime)
  })

  it('shows the signing that is out, not a newer draft of the same document', async () => {
    const usual = vi.mocked(api.get).getMockImplementation()!
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path.startsWith('/envelopes?')) {
        return { envelopes: [{ id: 'env-draft', status: 'draft' }, { id: 'env-sent', status: 'sent' }] }
      }
      if (path.startsWith('/envelopes/')) {
        return { envelope: { id: 'env-sent', status: 'sent', owner: 'u1', orderPolicy: 'parallel' }, slots: [], documents: [] }
      }

      return usual(path)
    })

    await open()

    expect(api.get).toHaveBeenCalledWith('/envelopes/env-sent')
  })
})
