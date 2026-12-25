import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { api } from '@/lib/api'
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
      { filename: 'a.asice', mime: 'application/vnd.etsi.asic-e+zip', status: 'signed', innerFiles: inner },
      'Download the original',
    ],
  ])('%s', async (_, meta, label) => {
    expect(await reviewLinks(meta)).toEqual([label])
  })
})
