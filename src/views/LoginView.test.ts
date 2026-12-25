import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { i18n } from '@/i18n'
import { api } from '@/lib/api'
import { useSessionStore } from '@/stores/session'
import { askCardState } from '@/lib/webeid'
import LoginView from './LoginView.vue'

vi.mock('@/lib/api', () => ({ api: { post: vi.fn(), get: vi.fn() } }))
vi.mock('@/lib/webeid', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/webeid')>()
  return { ...actual, askCardState: vi.fn() }
})

async function mountLogin() {
  i18n.global.locale.value = 'en'
  setActivePinia(createPinia())
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'login', component: LoginView },
      { path: '/verify', name: 'verify', component: { template: '<div />' } },
      { path: '/welcome', name: 'landing', component: { template: '<div />' } },
    ],
  })
  await router.push('/login')
  return mount(LoginView, { global: { plugins: [i18n, router] } })
}

describe('LoginView', () => {
  const assign = vi.fn()

  beforeEach(() => {
    vi.mocked(api.post).mockReset()
    vi.mocked(api.post).mockResolvedValue({ authorize_url: 'https://auth.example/authorize' })
    vi.stubGlobal('location', { ...window.location, assign })
    vi.mocked(askCardState).mockReset()
    vi.mocked(askCardState).mockResolvedValue('unknown')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    assign.mockReset()
  })

  // Each button asks for its method by the auth service's own name; a provider's
  // code is never sent from here. The card is a redirect too: the auth service
  // reads it on its own sign-in page.
  it.each([
    ['eParaksts Mobile', 'eparakstsMobile'],
    ['eID card', 'webEid'],
    ['eID Scan', 'eidScan'],
  ])('%s asks the sign-in for %s', async (label, method) => {
    const w = await mountLogin()

    await w.get(`button[aria-label="${label}"]`).trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/login/start', { acr_values: method })
    expect(assign).toHaveBeenCalledWith('https://auth.example/authorize')
  })

  it('says the card state under the card option only, and the option stays pressable', async () => {
    vi.mocked(askCardState).mockResolvedValue('noProgram')
    const w = await mountLogin()
    await flushPromises()

    expect(w.findAll('[data-testid="card-state"]')).toHaveLength(1)
    expect(w.get('[data-testid="card-state"]').text()).toContain('The eID program is not answering.')

    // Asking again is not a sign-in.
    await w.get('[data-testid="card-state"] button').trigger('click')
    await flushPromises()
    expect(api.post).not.toHaveBeenCalled()

    await w.get('button[aria-label="eID card"]').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/login/start', { acr_values: 'webEid' })
  })

  it('says that the session ended when it did, and nothing from the address', async () => {
    const w = await mountLogin()
    await w.vm.$router.push('/login?ended=1&reason=anything')
    await flushPromises()
    expect(w.find('[data-testid="session-ended"]').exists()).toBe(false)

    const session = useSessionStore()
    session.status = 'authenticated'
    session.expire()
    await flushPromises()

    expect(w.get('[data-testid="session-ended"]').text()).toBe('Your session has ended. Please sign in again.')
  })
})
