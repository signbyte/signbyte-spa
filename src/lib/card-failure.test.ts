import { describe, it, expect } from 'vitest'
import { classifyCardFailure } from './card-failure'

describe('what a failed card call means', () => {
  it.each([
    ['ERR_WEBEID_EXTENSION_UNAVAILABLE', 'extensionMissing'],
    ['ERR_WEBEID_NATIVE_UNAVAILABLE', 'notReady'],
    ['ERR_WEBEID_NATIVE_FATAL', 'notReady'],
    ['ERR_WEBEID_ACTION_TIMEOUT', 'other'],
    ['ERR_WEBEID_USER_TIMEOUT', 'other'],
    ['ERR_WEBEID_USER_CANCELLED', 'other'],
    [undefined, 'other'],
  ])('%s is %s', (code, kind) => {
    expect(classifyCardFailure({ code })).toBe(kind)
  })
})
