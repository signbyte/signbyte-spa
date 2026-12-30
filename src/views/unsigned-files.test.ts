import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { Component } from 'vue'
import { i18n } from '@/i18n'
import { api, toApiError } from '@/lib/api'
import { readSigningCertificate, signDigest } from '@/lib/webeid'
import { useSessionStore } from '@/stores/session'
import { useFileConfirmationsStore } from '@/stores/fileConfirmations'
import VerifyPanel from '@/components/VerifyPanel.vue'
import DocumentHubView from './DocumentHubView.vue'
import NewSigningView from './NewSigningView.vue'
import SigningView from './SigningView.vue'

// A signed container may hold a file that not every signature covers. The person is
// shown which, and says they understand it before they sign it too.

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

enableAutoUnmount(afterEach)

const COVERED = 'Contract_2026-014.pdf'
const UNSIGNED = 'Annex_1.pdf'
const SECOND = 'Annex_2.pdf'
const REFUSED = 'err:signing:filesNotSignedByAll'

interface File {
  name: string
  mediaType: string
  size: number
  notSignedByAll?: boolean
  holdsUnsignedFile?: boolean
}
const file = (name: string, notSignedByAll?: boolean): File => ({
  name,
  mediaType: 'application/pdf',
  size: 1000,
  ...(notSignedByAll ? { notSignedByAll } : {}),
})

const ALL_COVERED = [file(COVERED), file(UNSIGNED)]
const MIXED = [file(COVERED), file(UNSIGNED, true)]
const SEVERAL = [file(COVERED), file(UNSIGNED, true), file(SECOND, true)]

const container = (innerFiles: File[], other: Record<string, unknown> = {}) => ({
  chainRootId: 'doc-1',
  id: 'doc-1',
  kind: 'container',
  status: 'signed',
  filename: 'contract.asice',
  mime: 'application/vnd.etsi.asic-e+zip',
  size: 3000,
  hasSignatures: true,
  platformSigned: false,
  preservationClass: 'standard',
  retentionUntil: '2099-01-01T00:00:00Z',
  chainCreatedAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  innerFiles,
  ...other,
})

let chain = container(MIXED)
let slot: Record<string, unknown> = {}
let envelopeStatus = 'in_progress'
let signAnswers: (() => unknown)[] = []

const posted = (suffix: string) => vi.mocked(api.post).mock.calls.filter(([path]) => path.endsWith(suffix))
const signBodies = () => posted('/sign').map(([, body]) => body as { confirmedFiles?: string[] })

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  chain = container(MIXED)
  slot = { id: 'slot-1', orderIndex: 0, status: 'pending', you: true }
  envelopeStatus = 'in_progress'
  signAnswers = []
  vi.mocked(readSigningCertificate).mockResolvedValue('cert')
  vi.mocked(signDigest).mockResolvedValue('signature')
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path.startsWith('/signings/')) return { jobId: 'job-1', state: 'FAILED' }
    if (path.startsWith('/envelopes/')) {
      return {
        envelope: { id: 'env-1', status: envelopeStatus, version: 1, orderPolicy: 'parallel' },
        slots: [slot],
        documents: [{ documentId: 'doc-1' }],
      }
    }
    if (path.startsWith('/envelopes')) return { envelopes: [] }
    if (path.endsWith('/chain')) return chain
    if (path.includes('/preview')) return { documentId: 'doc-1', renderable: false }

    return chain
  })
  vi.mocked(api.post).mockImplementation(async (path: string) => {
    if (path.includes('/validate')) return { verdict: 'TOTAL_PASSED', pass: true, containerForm: 'ASiC-E', signedFiles: [COVERED] }
    if (path.endsWith('/sign')) {
      const answer = signAnswers.shift()

      return answer ? answer() : { jobId: 'job-1', state: 'SIGNING', documents: [{ documentId: 'doc-1', digest: 'ZA==' }] }
    }

    return { jobId: 'job-1', state: 'SIGNING' }
  })
})
afterEach(() => {
  i18n.global.locale.value = 'en'
  document.body.innerHTML = ''
})

function person(flows: string[] = ['webEid']): Pinia {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSessionStore().identity = {
    sub: 'user-1',
    name: 'Test Person',
    loa: 'high',
    loginMethod: 'webEid',
    permittedFlows: flows,
    canEseal: null,
    seals: [],
  }

  return pinia
}

async function show(view: Component, path: string, pinia: Pinia, locale: 'en' | 'lv' = 'en') {
  i18n.global.locale.value = locale
  const stub = { template: '<div />' }
  const at = (p: string) => (path.split('?')[0] === p ? view : stub)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: stub },
      { path: '/history', name: 'history', component: stub },
      { path: '/documents/:id', name: 'document-hub', component: at('/documents/doc-1') },
      { path: '/sign/new', name: 'sign-new', component: at('/sign/new') },
      { path: '/envelopes/:id', name: 'envelope', component: stub },
      { path: '/envelopes/:id/slots/:slot/sign', name: 'sign-slot', component: at('/envelopes/env-1/slots/slot-1/sign') },
    ],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(view, {
    attachTo: document.body,
    global: {
      plugins: [pinia, router, i18n],
      stubs: { AppShell: { template: '<div><slot /></div>' }, SigningStepper: true },
    },
  })
  await flushPromises()

  return Object.assign(w, { router })
}

const hub = (pinia = person(), locale: 'en' | 'lv' = 'en', query = '') =>
  show(DocumentHubView, `/documents/doc-1${query}`, pinia, locale)
const signingPage = (pinia = person(), locale: 'en' | 'lv' = 'en') =>
  show(SigningView, '/envelopes/env-1/slots/slot-1/sign?doc=doc-1', pinia, locale)

type Shown = Awaited<ReturnType<typeof show>>

const buttonNamed = (w: Shown, label: string) => w.findAll('button').find((b) => b.text() === label)
async function press(w: Shown, label: string) {
  const button = buttonNamed(w, label)
  expect(button, `button "${label}"`).toBeDefined()
  await button!.trigger('click')
  await flushPromises()
}
const question = (w: Shown) => w.find('[data-testid="confirm-unsigned-files"]')
// Enter as a browser gives it: the focused element gets the key, and a button is clicked.
async function pressEnter() {
  const focused = document.activeElement as HTMLElement
  focused.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  if (focused instanceof HTMLButtonElement) focused.click()
  await flushPromises()
}
const note = (w: Shown) => w.find('[data-testid="unsigned-files-note"]')
const tagged = (w: Shown) =>
  w
    .findAll('[data-testid="unsigned-file-tag"]')
    .map((t) => t.element.closest('[role="button"], [role="tab"]')!.textContent)

describe('the document page', () => {
  it('says nothing and asks nothing when every signature covers every file', async () => {
    chain = container(ALL_COVERED)
    const w = await hub()

    expect(note(w).exists()).toBe(false)
    expect(w.text()).toContain('This file already contains a signature')
    expect(w.find('[data-testid="unsigned-file-tag"]').exists()).toBe(false)

    await press(w, 'Start signing')
    expect(question(w).exists()).toBe(false)
    expect(w.router.currentRoute.value.name).toBe('sign-new')
  })

  it.each([
    [
      'en',
      'The container holds an unsigned file.',
      'Not signed by everybody',
      'Not everybody who signed the container has signed this file.',
      'Not everybody has signed Annex_1.pdf. Your signature will cover it too.',
      'Start signing',
    ],
    [
      'lv',
      'Konteiners satur neparakstītu failu.',
      'Nav parakstījuši visi',
      'Šo failu nav parakstījuši visi, kas ir parakstījuši konteineru.',
      'Failu Annex_1.pdf nav parakstījuši visi. Jūsu paraksts attieksies arī uz to.',
      'Sākt parakstīšanu',
    ],
  ] as const)('marks the file and asks before signing (%s)', async (locale, band, row, strip, ask, start) => {
    const w = await hub(person(), locale)

    expect(note(w).text()).toBe(band)
    expect(w.text()).not.toContain(locale === 'en' ? 'already contains a signature' : 'jau ir paraksts')
    expect(tagged(w)).toHaveLength(1)
    expect(tagged(w)[0]).toContain(UNSIGNED)
    expect(tagged(w)[0]).toContain(row)

    // The mark stands above the preview of the marked file only.
    expect(w.find('[data-testid="unsigned-file-strip"]').exists()).toBe(false)
    await w.findAll('[role="button"]').find((r) => r.text().includes(UNSIGNED))!.trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="unsigned-file-strip"]').text()).toBe(strip)

    await press(w, start)
    expect(question(w).text()).toContain(ask)
    expect(buttonNamed(w, start)).toBeUndefined()
    // The question has the focus, not a button; Tab reaches the confirming one first.
    expect(document.activeElement).toBe(question(w).element)
    expect(question(w).findAll('button').map((b) => b.attributes('data-testid'))).toEqual([
      'confirm-unsigned-yes',
      'confirm-unsigned-no',
    ])
    expect(w.router.currentRoute.value.name).toBe('document-hub')
  })

  it('is not answered by Enter right after it opened', async () => {
    const w = await signingPage(person(['webEid', 'eidScan']))
    await press(w, 'Sign')
    await pressEnter()

    expect(question(w).exists()).toBe(true)
    expect(readSigningCertificate).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('is cancelled by Escape', async () => {
    const w = await hub()
    await press(w, 'Start signing')
    await question(w).trigger('keydown', { key: 'Escape' })
    await flushPromises()

    expect(question(w).exists()).toBe(false)
    expect(document.activeElement).toBe(buttonNamed(w, 'Start signing')!.element)
  })

  it.each([
    ['en', 'The container holds unsigned files.', 'Not everybody has signed Annex_1.pdf, Annex_2.pdf. Your signature will cover them too.'],
    ['lv', 'Konteiners satur neparakstītus failus.', 'Failus Annex_1.pdf, Annex_2.pdf nav parakstījuši visi. Jūsu paraksts attieksies arī uz tiem.'],
  ] as const)('names every marked file, none behind the fold (%s)', async (locale, band, ask) => {
    chain = container(SEVERAL)
    const w = await hub(person(), locale)

    expect(note(w).text()).toBe(band)
    expect(tagged(w)).toHaveLength(2)
    await press(w, i18n.global.t('hub.act.addCoSigners'))
    expect(question(w).text()).toContain(ask)
  })

  it('sends nothing and gives the button and the focus back on cancel', async () => {
    const w = await hub()
    await press(w, 'Add co-signers')
    await press(w, 'Cancel')

    expect(question(w).exists()).toBe(false)
    expect(document.activeElement).toBe(buttonNamed(w, 'Add co-signers')!.element)
    expect(api.post).not.toHaveBeenCalled()
    expect(w.router.currentRoute.value.name).toBe('document-hub')

    // Nothing was remembered.
    await press(w, 'Start signing')
    expect(question(w).exists()).toBe(true)
  })

  it('keeps the mark after a further signature, and the trail says who confirmed', async () => {
    chain = container(MIXED, { platformSigned: true })
    envelopeStatus = 'completed'
    slot = { ...slot, status: 'signed', signedAt: '2026-01-02T10:00:00Z', confirmedFiles: [UNSIGNED] }

    for (const [locale, heading, confirmed, signed] of [
      ['en', 'Audit trail', 'Test Person confirmed signing Annex_1.pdf too, which not everybody had signed', 'Signed by Test Person'],
      ['lv', 'Darbību audits', 'Test Person apstiprināja, ka paraksta arī Annex_1.pdf, ko nav parakstījuši visi', 'Parakstīja Test Person'],
    ] as const) {
      const w = await hub(person(), locale, '?env=env-1')
      expect(note(w).exists()).toBe(true)
      expect(tagged(w)).toHaveLength(1)
      await press(w, locale === 'en' ? 'Show all' : 'Rādīt visu')
      expect(w.text()).toContain(heading)
      expect(w.text()).toContain(confirmed)
      expect(w.text().indexOf(confirmed)).toBeLessThan(w.text().indexOf(signed))
    }
  })

  it('has no trail line for a signer who confirmed nothing', async () => {
    envelopeStatus = 'completed'
    slot = { ...slot, status: 'signed', signedAt: '2026-01-02T10:00:00Z' }
    const w = await hub(person(), 'en', '?env=env-1')
    await press(w, 'Show all')

    expect(w.text()).toContain('Signed by Test Person')
    expect(w.text()).not.toContain('confirmed signing')
  })

  it('passes the marked files to the validation report', async () => {
    const w = await hub()
    await press(w, 'Validate signatures')

    expect(w.get('[data-testid="unsigned-files-line"]').text()).toBe('Not everybody has signed Annex_1.pdf.')
  })

  it('does not call a container without a signature signed', async () => {
    chain = container(ALL_COVERED, { hasSignatures: false })
    const w = await hub()

    expect(note(w).exists()).toBe(false)
    expect(w.text()).not.toContain('already contains a signature')
    expect(buttonNamed(w, 'Validate signatures')).toBeUndefined()
    await press(w, 'Start signing')
    expect(question(w).exists()).toBe(false)
    expect(w.router.currentRoute.value.name).toBe('sign-new')
  })
})

describe('the invited person', () => {
  it('is asked for themselves, and not asked again on the signing page', async () => {
    const pinia = person()
    const w = await hub(pinia, 'en', '?env=env-1')

    await press(w, 'Review & sign')
    expect(question(w).exists()).toBe(true)
    await press(w, 'I understand, sign all files')
    expect(w.router.currentRoute.value.name).toBe('sign-slot')

    const signing = await signingPage(pinia)
    expect(question(signing).exists()).toBe(false)
    expect(signBodies()).toHaveLength(1)
    expect(signBodies()[0].confirmedFiles).toEqual([UNSIGNED])
  })

  it('gets the button back on cancel', async () => {
    const w = await hub(person(), 'en', '?env=env-1')
    await press(w, 'Review & sign')
    await press(w, 'Cancel')

    expect(document.activeElement).toBe(buttonNamed(w, 'Review & sign')!.element)
    expect(w.router.currentRoute.value.name).toBe('document-hub')
  })

  it("is not spared by another person's answer in the same page", async () => {
    const pinia = person()
    const w = await hub(pinia)
    await press(w, 'Start signing')
    await press(w, 'I understand, sign all files')

    useSessionStore().identity = { ...useSessionStore().identity!, sub: 'user-2' }
    const signing = await signingPage(pinia)
    expect(question(signing).exists()).toBe(true)
    expect(posted('/sign')).toEqual([])
  })
})

describe('the review step of a new signing', () => {
  it('marks the file and asks the same question before going on', async () => {
    const pinia = person()
    const w = await show(NewSigningView, '/sign/new?doc=doc-1', pinia)

    expect(tagged(w)).toHaveLength(1)
    expect(tagged(w)[0]).toContain(UNSIGNED)
    await w.findAll('[role="tab"]')[1].trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="unsigned-file-strip"]').exists()).toBe(true)

    await press(w, 'Looks correct — continue')
    expect(question(w).text()).toContain('Not everybody has signed Annex_1.pdf.')
    await press(w, 'Cancel')
    expect(document.activeElement).toBe(buttonNamed(w, 'Looks correct — continue')!.element)
    expect(w.text()).toContain("Review what you'll sign")

    await press(w, 'Looks correct — continue')
    await press(w, 'I understand, sign all files')
    expect(w.text()).not.toContain("Review what you'll sign")
  })

  it('does not ask again what was answered on the document page', async () => {
    const pinia = person()
    const page = await hub(pinia)
    await press(page, 'Start signing')
    await press(page, 'I understand, sign all files')

    const w = await show(NewSigningView, '/sign/new?doc=doc-1', pinia)
    await press(w, 'Looks correct — continue')
    expect(question(w).exists()).toBe(false)
    expect(w.text()).not.toContain("Review what you'll sign")
  })
})

describe('an uploaded container without a signature', () => {
  // The service keeps its status `signed`, so that nobody changes it.
  beforeEach(() => {
    chain = container(ALL_COVERED, { hasSignatures: false })
  })
  const SIGNED_NOTE = 'This file already contains a signature'

  it('is not called signed in a signing started from its page', async () => {
    const w = await show(NewSigningView, '/sign/new?doc=doc-1', person())
    await press(w, 'Back')

    expect(w.text()).not.toContain(SIGNED_NOTE)
    // Locked as before: one row for the container itself.
    expect(w.findAll('[role="option"]').map((r) => r.text())).toEqual([expect.stringContaining('contract.asice')])
  })

  it('is one sealed row right after the upload', async () => {
    vi.mocked(api.postForm).mockResolvedValue({ id: 'doc-1', hasSignatures: false })
    const answers = vi.mocked(api.get).getMockImplementation()!
    vi.mocked(api.get).mockImplementation(async (path: string) =>
      path === '/documents' ? { documents: [], count: 0 } : answers(path),
    )
    const w = await show(NewSigningView, '/sign/new', person())
    const input = w.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new window.File(['x'], 'contract.asice')] })
    await input.trigger('change')
    await flushPromises()

    expect(w.text()).not.toContain(SIGNED_NOTE)
    const rows = w.findAll('[role="option"]')
    expect(rows.map((r) => r.text())).toEqual([expect.stringContaining('contract.asice')])
    expect(rows[0].attributes('draggable')).toBeUndefined()
  })

  it('is still called signed where it holds a signature', async () => {
    chain = container(ALL_COVERED)
    const w = await show(NewSigningView, '/sign/new?doc=doc-1', person())
    await press(w, 'Back')

    expect(w.text()).toContain(SIGNED_NOTE)
  })
})

describe('a signing that can never succeed', () => {
  const sentences = {
    en: 'This document can no longer be signed here. Upload it again.',
    lv: 'Šo dokumentu te vairs nevar parakstīt. Augšupielādējiet to vēlreiz.',
  }

  it.each([
    ['en', 'webEid', REFUSED],
    ['lv', 'eparakstsMobile', REFUSED],
    ['en', 'eparakstsMobile', 'err:document:changedAfterSigning'],
    ['lv', 'webEid', 'err:document:changedAfterSigning'],
  ] as const)('says so without offering to try again (%s, %s, %s)', async (locale, flow, code) => {
    chain = container(ALL_COVERED)
    signAnswers = [
      () => {
        throw toApiError(409, { code })
      },
    ]
    const w = await signingPage(person([flow]), locale)

    expect(w.get('[role="alert"]').text()).toContain(sentences[locale])
    expect(w.find('[data-testid="retry-failed"]').exists()).toBe(false)
    expect(buttonNamed(w, i18n.global.t('signing.retry'))).toBeUndefined()
    expect(question(w).exists()).toBe(false)
  })

  it('still offers to try again when the document cannot be read after the refusal', async () => {
    const answers = vi.mocked(api.get).getMockImplementation()!
    chain = container(ALL_COVERED)
    signAnswers = [
      () => {
        vi.mocked(api.get).mockImplementation(async (path: string) => {
          if (path === '/documents/doc-1') throw toApiError(502, {})

          return answers(path)
        })
        throw toApiError(409, { code: REFUSED })
      },
    ]
    const w = await signingPage()

    expect(buttonNamed(w, 'Try again')).toBeDefined()
  })
})

describe('a file name with direction characters', () => {
  const NAME = 'Annex\u202Efdp.exe\u2066\u200F.pdf'
  const SHOWN = 'Annex\uFFFDfdp.exe\uFFFD\uFFFD.pdf'
  const DIRECTION = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/
  // Text and the attributes a person hears or sees on hover.
  const clean = (w: Shown) => expect(w.html()).not.toMatch(DIRECTION)

  beforeEach(() => {
    chain = container([file(COVERED), file(NAME, true)])
  })

  it('is shown harmlessly on the page, in the question, the trail and the report', async () => {
    envelopeStatus = 'completed'
    slot = { ...slot, status: 'signed', signedAt: '2026-01-02T10:00:00Z', confirmedFiles: [NAME] }
    const w = await hub(person(), 'en', '?env=env-1')
    await press(w, 'Show all')
    await w.findAll('[role="button"]').find((r) => r.text().includes(SHOWN))!.trigger('click')
    await flushPromises()

    expect(w.text()).toContain(`confirmed signing ${SHOWN} too`)
    await press(w, 'Start signing')
    expect(question(w).text()).toContain(SHOWN)
    clean(w)
  })

  it('is shown harmlessly in the report', async () => {
    const w = await hub()
    await press(w, 'Validate signatures')

    expect(w.get('[data-testid="unsigned-files-line"]').text()).toBe(`Not everybody has signed ${SHOWN}.`)
    clean(w)
  })

  it('is shown harmlessly in the wizard and sent as it is', async () => {
    const pinia = person()
    const w = await show(NewSigningView, '/sign/new?doc=doc-1', pinia)
    expect(w.text()).toContain(SHOWN)
    await press(w, 'Looks correct — continue')
    expect(question(w).text()).toContain(SHOWN)
    clean(w)
    await press(w, 'I understand, sign all files')

    // The last step, reached with a co-signer invited, lists the files once more.
    await w.get('#cosigner').setValue(`PNOLV-${'1'.repeat(6)}-${'1'.repeat(5)}`)
    await press(w, i18n.global.t('newSigning.recipients.add'))
    await press(w, i18n.global.t('newSigning.recipients.continue'))
    expect(w.text()).toContain(`2. ${SHOWN}`)
    clean(w)

    await signingPage(pinia)
    expect(signBodies()[0].confirmedFiles).toEqual([NAME])
  })
})

describe('the signing page reached past the question', () => {
  it.each([
    ['en', 'Not everybody has signed Annex_1.pdf. Your signature will cover it too.', 'I understand, sign all files'],
    ['lv', 'Failu Annex_1.pdf nav parakstījuši visi. Jūsu paraksts attieksies arī uz to.', 'Saprotu, parakstu visus failus'],
  ] as const)('asks before anything is read or sent (%s)', async (locale, ask, yes) => {
    const w = await signingPage(person(), locale)

    expect(question(w).text()).toContain(ask)
    expect(readSigningCertificate).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()

    await press(w, yes)
    expect(signBodies()).toHaveLength(1)
    expect(signBodies()[0].confirmedFiles).toEqual([UNSIGNED])
  })

  it.each([['webEid'], ['eparakstsMobile']])('asks on the Sign button too, and cancel sends nothing (%s)', async (flow) => {
    const w = await signingPage(person([flow, 'eidScan']))
    expect(question(w).exists()).toBe(false)

    await press(w, 'Sign')
    expect(question(w).exists()).toBe(true)
    await press(w, 'Cancel')

    expect(question(w).exists()).toBe(false)
    expect(document.activeElement).toBe(buttonNamed(w, 'Sign')!.element)
    expect(api.post).not.toHaveBeenCalled()
    expect(readSigningCertificate).not.toHaveBeenCalled()
  })

  it.each([['webEid'], ['eparakstsMobile']])('shows the question, not an error, when the service refuses (%s)', async (flow) => {
    // What was read on arrival marked nothing; the service knows better.
    chain = container(ALL_COVERED)
    signAnswers = [
      () => {
        chain = container(MIXED)
        throw toApiError(409, { code: REFUSED })
      },
    ]
    const w = await signingPage(person([flow]))

    expect(question(w).text()).toContain(UNSIGNED)
    expect(w.text()).not.toContain('Try again')
    expect(posted('/abandon')).toEqual([])

    await press(w, 'I understand, sign all files')
    expect(signBodies()[1].confirmedFiles).toEqual([UNSIGNED])
  })

  it('sends no confirmation where nothing is marked', async () => {
    chain = container(ALL_COVERED)
    const w = await signingPage()

    expect(question(w).exists()).toBe(false)
    expect(signBodies()).toHaveLength(1)
    expect(signBodies()[0]).not.toHaveProperty('confirmedFiles')
  })
})

describe('a new try after a return from a provider, whose address names no document', () => {
  // The signing that was returned to has failed; the person tries again.
  async function tryAgain(query = 'job=job-1') {
    const pinia = person(['eparakstsMobile'])
    const w = await show(SigningView, `/envelopes/env-1/slots/slot-1/sign?${query}`, pinia)
    await press(w, 'Try again')
    // Nothing is picked after a return: the person picks the method again.
    await w.get('[role="radio"]').trigger('click')
    await press(w, 'Sign')

    return w
  }

  it("sends the envelope's document", async () => {
    chain = container(ALL_COVERED)
    await tryAgain()

    expect(signBodies()).toEqual([expect.objectContaining({ documentId: 'doc-1' })])
  })

  it('asks about marked files first, then sends the names and the document', async () => {
    const w = await tryAgain()
    expect(question(w).text()).toContain(UNSIGNED)
    expect(posted('/sign')).toEqual([])

    await press(w, 'I understand, sign all files')
    expect(signBodies()).toEqual([expect.objectContaining({ documentId: 'doc-1', confirmedFiles: [UNSIGNED] })])
  })

  it('keeps the choice to wrap a PDF in a container', async () => {
    chain = container([], { mime: 'application/pdf' })
    sessionStorage.setItem('wizard-container:env-1', '1')
    await tryAgain()

    expect(signBodies()).toEqual([expect.objectContaining({ sigFormat: 'XAdES' })])
  })

  it('sends nothing when the envelope cannot be read', async () => {
    const answers = vi.mocked(api.get).getMockImplementation()!
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path.startsWith('/envelopes/')) throw toApiError(502, {})

      return answers(path)
    })
    const w = await tryAgain()

    expect(posted('/sign')).toEqual([])
    expect(w.text()).toContain('Signing could not be completed. Please try again.')
    expect(question(w).exists()).toBe(false)
  })
})

describe('the report after a signing', () => {
  const signedAnswer = { verdict: 'TOTAL_PASSED', pass: true, containerForm: 'ASiC-E', signedFiles: [COVERED, UNSIGNED] }
  // What the document's read answers; null = it cannot be read.
  let document_: (() => unknown) | null = null

  beforeEach(() => {
    document_ = () => chain
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path.startsWith('/signings/')) return { jobId: 'job-1', state: 'COMPLETED', signatureId: 'sig-1' }
      if (path.startsWith('/signatures/')) return signedAnswer
      if (path.startsWith('/envelopes/')) {
        return { envelope: { id: 'env-1', status: 'completed' }, slots: [slot], documents: [{ documentId: 'doc-1' }] }
      }
      if (path === '/documents/doc-1' && document_) return document_()
      throw toApiError(404, {})
    })
  })

  // Signs, or returns from a provider, and opens the report of the completion screen.
  async function report(way: 'address' | 'return', locale: 'en' | 'lv') {
    vi.useFakeTimers()
    const pinia = person(way === 'address' ? ['webEid'] : ['eparakstsMobile'])
    const query = way === 'address' ? 'doc=doc-1' : 'job=job-1'
    const w = await show(SigningView, `/envelopes/env-1/slots/slot-1/sign?${query}`, pinia, locale)
    if (way === 'address' && question(w).exists()) {
      await w.get('[data-testid="confirm-unsigned-yes"]').trigger('click')
    }
    await vi.advanceTimersByTimeAsync(10_000)
    // Vue drops a click older than its listener, so the clock stays ahead until after it.
    await press(w, i18n.global.t('signing.done.viewReport'))
    vi.useRealTimers()

    return w
  }

  it.each([
    ['address', 'en', 'Not everybody has signed Annex_1.pdf.'],
    ['address', 'lv', 'Failu Annex_1.pdf nav parakstījuši visi.'],
    ['return', 'en', 'Not everybody has signed Annex_1.pdf.'],
    ['return', 'lv', 'Failu Annex_1.pdf nav parakstījuši visi.'],
  ] as const)('marks the files (document named in the %s, %s)', async (way, locale, line) => {
    const w = await report(way, locale)

    expect(w.get('[data-testid="unsigned-files-line"]').text()).toBe(line)
    const files = w.findAll('[data-testid="included-file"]').map((f) => f.text())
    expect(files[1]).toContain(UNSIGNED)
    expect(files[1]).toContain(i18n.global.t('unsignedFiles.row'))
  })

  it.each(['address', 'return'] as const)('is as before when the files cannot be read (%s)', async (way) => {
    document_ = null
    const w = await report(way, 'en')

    expect(w.get('[data-testid="verdict-code"]').text()).toBe('TOTAL_PASSED')
    expect(w.find('[data-testid="unsigned-files-line"]').exists()).toBe(false)
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })
})

describe('the public check page', () => {
  async function check(answer: Record<string, unknown>, locale: 'en' | 'lv' = 'en') {
    i18n.global.locale.value = locale
    vi.mocked(api.postForm).mockResolvedValue({
      verdict: 'TOTAL_PASSED',
      pass: true,
      containerForm: 'ASiC-E',
      signedFiles: [COVERED],
      ...answer,
    })
    vi.useFakeTimers()
    const w = mount(VerifyPanel, { global: { plugins: [i18n] } })
    const input = w.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new window.File(['x'], 'contract.asice')] })
    await input.trigger('change')
    await vi.runAllTimersAsync()
    vi.useRealTimers()

    return w
  }

  it.each([
    ['en', 'Not everybody has signed Annex_1.pdf.', 'Not signed by everybody'],
    ['lv', 'Failu Annex_1.pdf nav parakstījuši visi.', 'Nav parakstījuši visi'],
  ] as const)('keeps the verdict and marks the file (%s)', async (locale, line, row) => {
    const w = await check({ filesNotSignedByAll: [UNSIGNED] }, locale)

    expect(w.get('[data-testid="verdict-code"]').text()).toBe('TOTAL_PASSED')
    expect(w.get('[data-testid="unsigned-files-line"]').text()).toBe(line)
    const files = w.findAll('[data-testid="included-file"]').map((f) => f.text())
    expect(files).toHaveLength(2)
    expect(files[0]).toBe(COVERED)
    expect(files[1]).toContain(UNSIGNED)
    expect(files[1]).toContain(row)
  })

  it('marks nothing when the answer does not say', async () => {
    const w = await check({})

    expect(w.find('[data-testid="unsigned-files-line"]').exists()).toBe(false)
    expect(w.findAll('[data-testid="included-file"]').map((f) => f.text())).toEqual([COVERED])
  })
})

describe('a signed container beside other files', () => {
  const INNER = 'counterparty.asice'
  const inner = { ...file(INNER, true), mediaType: 'application/vnd.etsi.asic-e+zip', holdsUnsignedFile: true }
  const draft = (files: File[]) => container(files, { status: 'received', hasSignatures: false })
  const said = (w: Shown) =>
    question(w)
      .findAll('p span.block')
      .map((e) => e.text())
      .join(' ')

  it.each([
    [
      'en',
      'It holds an unsigned file',
      'This is a signed container, and it holds a file that not everybody has signed.',
      'The container counterparty.asice holds a file that not everybody has signed. Your signature will cover it too.',
      'Start signing',
    ],
    [
      'lv',
      'Tajā ir neparakstīts fails',
      'Šis ir parakstīts konteiners, un tajā ir fails, ko nav parakstījuši visi.',
      'Konteinerā counterparty.asice ir fails, ko nav parakstījuši visi. Jūsu paraksts attieksies arī uz to.',
      'Sākt parakstīšanu',
    ],
  ] as const)('is marked and asked about for the file inside it (%s)', async (locale, row, strip, ask, start) => {
    chain = draft([file(COVERED), inner])
    const w = await hub(person(), locale)

    expect(w.findAll('[data-testid="unsigned-file-tag"]').map((e) => e.text())).toEqual([row])
    expect(tagged(w)[0]).toContain(INNER)
    await w.findAll('[role="button"]').find((r) => r.text().includes(INNER))!.trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="unsigned-file-strip"]').text()).toBe(strip)

    await press(w, start)
    expect(said(w)).toBe(ask)
  })

  it('is asked about beside a file that not everybody has signed', async () => {
    chain = container([file(COVERED), file(UNSIGNED, true), inner, { ...inner, name: 'other.edoc' }])
    const w = await hub(person(), 'lv')

    expect(w.findAll('[data-testid="unsigned-file-tag"]').map((e) => e.text())).toEqual([
      'Nav parakstījuši visi',
      'Tajā ir neparakstīts fails',
      'Tajā ir neparakstīts fails',
    ])
    await press(w, 'Sākt parakstīšanu')
    expect(said(w)).toBe(
      'Failu Annex_1.pdf nav parakstījuši visi. Jūsu paraksts attieksies arī uz to. ' +
        'Konteineros counterparty.asice, other.edoc ir faili, ko nav parakstījuši visi. Jūsu paraksts attieksies arī uz tiem.',
    )
  })

  it('is confirmed on the signing page by its own name', async () => {
    chain = draft([file(COVERED), inner])
    const w = await signingPage()
    expect(said(w)).toContain('The container counterparty.asice holds a file')
    expect(api.post).not.toHaveBeenCalled()

    await press(w, 'I understand, sign all files')
    expect(signBodies().at(0)?.confirmedFiles).toEqual([INNER])
  })

  it('stands in the trail as what it is', async () => {
    chain = container([file(COVERED), file(UNSIGNED, true), inner], { platformSigned: true })
    envelopeStatus = 'completed'
    slot = { ...slot, status: 'signed', signedAt: '2026-01-02T10:00:00Z', confirmedFiles: [UNSIGNED, INNER] }
    const w = await hub(person(), 'en', '?env=env-1')
    await press(w, 'Show all')

    expect(w.text()).toContain('Test Person confirmed signing Annex_1.pdf too, which not everybody had signed')
    expect(w.text()).toContain(
      'Test Person confirmed signing counterparty.asice too, with a file inside that not everybody had signed',
    )
  })

  it('stands in the report as what it is', async () => {
    chain = container([file(COVERED), file(UNSIGNED, true), inner])
    const w = await hub()
    await press(w, 'Validate signatures')

    expect(w.get('[data-testid="unsigned-files-line"]').text()).toBe(
      'Not everybody has signed Annex_1.pdf. The container counterparty.asice holds a file that not everybody has signed.',
    )
    const listed = w.findAll('[data-testid="included-file"]').map((e) => e.text().replace(/\s+/g, ' '))
    expect(listed).toEqual([
      COVERED,
      expect.stringMatching(/^Annex_1\.pdf ?Not signed by everybody$/),
      expect.stringMatching(/^counterparty\.asice ?It holds an unsigned file$/),
    ])
  })

  it('is asked about anew after it was taken out of the draft', async () => {
    chain = draft([file(COVERED), file(SECOND), inner])
    const answers = vi.mocked(api.post).getMockImplementation()!
    vi.mocked(api.post).mockImplementation(async (path: string, ...rest) =>
      path.endsWith('/rebundle') ? draft([file(COVERED), file(SECOND)]) : answers(path, ...rest),
    )
    const w = await show(NewSigningView, '/sign/new?doc=doc-1', person())
    expect(tagged(w)[0]).toContain('It holds an unsigned file')
    await press(w, 'Looks correct — continue')
    expect(said(w)).toContain('The container counterparty.asice holds a file')
    await press(w, 'I understand, sign all files')
    const store = useFileConfirmationsStore()
    expect(store.isConfirmed(['doc-1'], [INNER])).toBe(true)

    await press(w, 'Back')
    await press(w, 'Back')
    await w.findAll('[aria-label="Remove file"]')[2].trigger('click')
    await flushPromises()

    expect(posted('/rebundle').map(([, body]) => body)).toEqual([{ entries: [{ name: COVERED }, { name: SECOND }] }])
    expect(store.isConfirmed(['doc-1'], [INNER])).toBe(false)
  })
})
