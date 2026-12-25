import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { i18n } from '@/i18n'
import { WEB_EID_INSTALL_URL } from '@/lib/webeid'
import CardReadiness from './CardReadiness.vue'

// The library as the page finds it. It is kept after the first load, so every test
// sets up this one object.
const webeid = {
  status: vi.fn(),
  authenticate: vi.fn(),
  getSigningCertificate: vi.fn(),
  sign: vi.fn(),
}

const failure = (code: string) => Object.assign(new Error(code), { code })

async function mountLine() {
  const w = mount(CardReadiness, { global: { plugins: [i18n] } })
  await flushPromises()

  return w
}

beforeEach(() => {
  vi.resetAllMocks()
  i18n.global.locale.value = 'en'
  window.webeid = webeid
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete window.webeid
})

describe('CardReadiness', () => {
  it('says ready, having asked only for the status', async () => {
    webeid.status.mockResolvedValue({})

    const w = await mountLine()

    expect(w.text()).toBe('Ready for the card')
    expect(webeid.status).toHaveBeenCalledTimes(1)
    expect(webeid.authenticate).not.toHaveBeenCalled()
    expect(webeid.getSigningCertificate).not.toHaveBeenCalled()
    expect(webeid.sign).not.toHaveBeenCalled()
  })

  it('says the extension is missing, with the way to install it', async () => {
    webeid.status.mockRejectedValue(failure('ERR_WEBEID_EXTENSION_UNAVAILABLE'))

    const w = await mountLine()

    expect(w.text()).toContain('Browser extension missing')
    expect(w.get('a').attributes('href')).toBe(WEB_EID_INSTALL_URL)
  })

  it('asks again by itself when the person comes back from installing', async () => {
    webeid.status
      .mockRejectedValueOnce(failure('ERR_WEBEID_EXTENSION_UNAVAILABLE'))
      .mockResolvedValue({})

    const w = await mountLine()
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(w.text()).toBe('Ready for the card')

    // Nothing is missing any more, so a further return asks nothing.
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(webeid.status).toHaveBeenCalledTimes(2)
  })

  it('asks nothing after it is gone', async () => {
    webeid.status.mockRejectedValue(failure('ERR_WEBEID_EXTENSION_UNAVAILABLE'))

    const w = await mountLine()
    w.unmount()
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()

    expect(webeid.status).toHaveBeenCalledTimes(1)
  })

  it.each(['ERR_WEBEID_NATIVE_UNAVAILABLE', 'ERR_WEBEID_NATIVE_FATAL', 'ERR_WEBEID_ACTION_TIMEOUT'])(
    'says the program does not answer on %s, and asks again on request',
    async (code) => {
      webeid.status.mockRejectedValueOnce(failure(code)).mockResolvedValue({})

      const w = await mountLine()
      expect(w.text()).toContain('The eID program is not answering. It may still be starting.')

      await w.get('button').trigger('click')
      await flushPromises()

      expect(webeid.status).toHaveBeenCalledTimes(2)
      expect(w.text()).toBe('Ready for the card')
    },
  )

  it.each([
    ['moves to the line when the button had it', true],
    ['stays where it was when the button did not have it', false],
  ])('the focus %s', async (_, onButton) => {
    webeid.status.mockRejectedValueOnce(failure('ERR_WEBEID_NATIVE_UNAVAILABLE')).mockResolvedValue({})
    const elsewhere = document.body.appendChild(document.createElement('input'))
    const w = mount(CardReadiness, { attachTo: document.body, global: { plugins: [i18n] } })
    await flushPromises()
    const button = w.get('button')
    const before = onButton ? (button.element as HTMLElement) : elsewhere
    before.focus()

    await button.trigger('click')
    await flushPromises()

    expect(document.activeElement).toBe(onButton ? w.get('[data-testid="card-state"]').element : elsewhere)
    w.unmount()
    elsewhere.remove()
  })

  it('claims nothing on a failure it cannot read', async () => {
    webeid.status.mockRejectedValue(failure('ERR_WEBEID_VERSION_MISMATCH'))

    const w = await mountLine()

    expect(w.text()).toBe('')
  })

  it('speaks of checking only when the answer is slow', async () => {
    vi.useFakeTimers()
    let answer: (value: unknown) => void = () => {}
    webeid.status.mockReturnValue(new Promise((resolve) => (answer = resolve)))

    const w = await mountLine()
    expect(w.text()).toBe('')

    await vi.advanceTimersByTimeAsync(1500)
    expect(w.text()).toBe('Checking the card program…')

    answer({})
    await flushPromises()
    expect(w.text()).toBe('Ready for the card')
  })

  it('is not there on a phone, and asks nothing', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15) Mobile')

    const w = await mountLine()

    expect(w.find('[data-testid="card-state"]').exists()).toBe(false)
    expect(webeid.status).not.toHaveBeenCalled()
  })
})
