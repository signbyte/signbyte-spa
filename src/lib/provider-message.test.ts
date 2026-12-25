import { describe, it, expect } from 'vitest'
import { toApiError } from '@/lib/api'
import { providerMessageOf } from './provider-message'

describe("the provider's message", () => {
  it('is the detail of a signing refusal', () => {
    expect(providerMessageOf(toApiError(422, { code: 'err:signing:providerRefused', detail: 'No' }))).toBe('No')
  })

  it.each([
    ["the portal's own refusal", 'err:signing:authCertificateRequired'],
    ["another domain's code", 'err:document:headMoved'],
    ['no code', undefined],
  ])('is never taken from %s', (_, code) => {
    expect(providerMessageOf(toApiError(409, { code, detail: 'Not their words' }))).toBe('')
  })
})
