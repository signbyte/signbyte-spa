import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { i18n } from '@/i18n'
import DocumentPreview from './DocumentPreview.vue'
import { api } from '@/lib/api'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn(), postForm: vi.fn(), del: vi.fn(), download: vi.fn() },
  }
})

const mockGet = vi.mocked(api.get)

function mountPreview() {
  return mount(DocumentPreview, {
    props: { documentId: 'doc-1', filename: 'lease.pdf' },
    global: { plugins: [i18n, createPinia()] },
  })
}

describe('DocumentPreview', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    i18n.global.locale.value = 'en'
  })

  it('renders inert page images with a pager, fetched by index through the portal API', async () => {
    mockGet
      .mockResolvedValueOnce({
        documentId: 'doc-1',
        renderable: true,
        pageCount: 2,
        pages: [
          { index: 0, width: 800, height: 1000, imageRef: 'a' },
          { index: 1, width: 800, height: 1000, imageRef: 'b' },
        ],
      })
      .mockResolvedValueOnce({ documentId: 'doc-1', pages: ['one', 'two'] })

    const w = mountPreview()
    await flushPromises()

    expect(w.get('img').attributes('src')).toContain('/documents/doc-1/preview/pages/0')
    expect(w.text()).toContain('page 1 of 2')

    const next = w.findAll('button').find((b) => b.text() === 'Next')
    await next?.trigger('click')

    expect(w.get('img').attributes('src')).toContain('/documents/doc-1/preview/pages/1')
    expect(w.text()).toContain('page 2 of 2')
  })

  it('offers download-to-review for a type that cannot be previewed', async () => {
    mockGet.mockResolvedValueOnce({
      documentId: 'doc-1',
      renderable: false,
      reason: 'unsupported_format',
      mime: 'text/plain',
    })

    const w = mountPreview()
    await flushPromises()

    expect(w.find('img').exists()).toBe(false)
    const dl = w.findAll('button').find((b) => b.text() === 'Download the original')
    await dl?.trigger('click')
    expect(w.emitted('download')).toBeTruthy()
  })

  it.each([
    ['en', 'Download the original (without signatures)'],
    ['lv', 'Lejupielādēt oriģinālu (bez parakstiem)'],
  ] as const)('says the original is without signatures when that is known, in %s', async (locale, label) => {
    i18n.global.locale.value = locale
    mockGet.mockResolvedValueOnce({ documentId: 'doc-1', renderable: false, mime: 'text/plain' })

    const w = mount(DocumentPreview, {
      props: { documentId: 'doc-1', filename: 'note.txt', unsignedOriginal: true },
      global: { plugins: [i18n, createPinia()] },
    })
    await flushPromises()

    expect(w.findAll('button').map((b) => b.text())).toContain(label)
    i18n.global.locale.value = 'en'
  })

  // Width cannot be measured here: these check that the line naming the file may break
  // inside a name without spaces, and is not cut (a phone has no other way to show it whole).
  const longName = 'a'.repeat(120) + '.pdf'

  it.each([
    ['a shown preview', { renderable: true, pageCount: 1, pages: [{ index: 0, width: 800, height: 1000, imageRef: 'a' }] }],
    ['a type that cannot be previewed', { renderable: false, reason: 'unsupported_format', mime: 'text/plain' }],
  ])('wraps a long file name, for %s', async (_state, manifest) => {
    mockGet.mockResolvedValueOnce({ documentId: 'doc-1', ...manifest })
    // The text layer is asked for only when there is a preview to show.
    if (manifest.renderable) mockGet.mockResolvedValueOnce({ documentId: 'doc-1', pages: [''] })

    const w = mount(DocumentPreview, {
      props: { documentId: 'doc-1', filename: longName },
      global: { plugins: [i18n, createPinia()] },
    })
    await flushPromises()

    const line = w.findAll('p').find((p) => p.text().includes(longName))
    expect(line?.classes()).toContain('wrap-anywhere')
    expect(line?.classes()).not.toContain('truncate')
  })

  it('shows a safe message and a retry on a transport failure', async () => {
    const { ApiError } = await import('@/lib/api')
    mockGet.mockRejectedValueOnce(new ApiError(502, 'upstream_error', {}))

    const w = mountPreview()
    await flushPromises()

    expect(w.text()).toContain('temporarily unavailable')
    expect(w.findAll('button').some((b) => b.text() === 'Try again')).toBe(true)
  })
})
