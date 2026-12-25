import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { api } from '@/lib/api'
import DashboardView from './DashboardView.vue'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn(), postForm: vi.fn(), del: vi.fn(), download: vi.fn() },
  }
})

const envelope = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `${id}.pdf`,
  status: 'in_progress',
  version: 1,
  docIds: [`doc-${id}`],
  slotCount: 2,
  signedCount: 1,
  yourTurn: true,
  ...extra,
})

async function open(filesDeleted: boolean) {
  const extra = filesDeleted ? { filesDeleted: true } : {}
  vi.mocked(api.get).mockResolvedValue({
    tasks: [{ envelope: envelope('invited', extra), slotId: 's2', orderIndex: 1, slotStatus: 'pending', yourTurn: true }],
    envelopes: [envelope('own', extra)],
    chains: [],
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  const blank = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: DashboardView },
      { path: '/history', name: 'history', component: blank },
      { path: '/documents/:id', name: 'document-hub', component: blank },
      { path: '/sign', name: 'sign-new', component: blank },
      { path: '/verify', name: 'verify', component: blank },
    ],
  })
  await router.push('/')
  await router.isReady()
  const w = mount(DashboardView, {
    global: { plugins: [pinia, router, i18n], stubs: { AppShell: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()

  return { w, router }
}

// The "awaiting you" counter's figure.
const awaiting = (w: Awaited<ReturnType<typeof open>>['w']) => w.findAll('.text-stat')[1].text()

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(() => {
  i18n.global.locale.value = 'en'
})

describe('DashboardView — a signing whose files are deleted', () => {
  it.each([
    ['en', "Files deleted: signing can't be finished"],
    ['lv', 'Faili ir dzēsti: parakstīšanu nevar pabeigt'],
  ] as const)("is a closed row; only the owner's leads to History (%s)", async (locale, sentence) => {
    i18n.global.locale.value = locale
    const { w, router } = await open(true)

    const rows = w.findAll('li')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.text()).toContain(sentence)
    }
    // The invited person's row comes first and has no page to lead to.
    expect(rows[0].find('a').exists()).toBe(false)
    expect(rows[1].get('a').attributes('href')).toBe('/history')
    expect(w.findAll('a[href="/history"]')).toHaveLength(2) // the owner's row, in both layouts
    // Nothing waits for the person, and the row itself opens nothing.
    expect(awaiting(w)).toBe('0')
    expect(w.find('tr[role="link"]').exists()).toBe(false)
    await rows[0].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('an open signing with its files counts and opens as before', async () => {
    const { w } = await open(false)

    expect(awaiting(w)).toBe('1')
    expect(w.findAll('tr[role="link"]')).toHaveLength(2)
  })
})
