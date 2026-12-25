// What went wrong in a Web eID call, as far as the person can do something about it.
// - extensionMissing: the browser extension did not acknowledge at all.
// - notReady: the extension is there, the eID program did not answer (it may
//   still be starting).
// - other: everything else. An action timeout is here: it comes after minutes,
//   long after any start-up.
export type CardFailure = 'extensionMissing' | 'notReady' | 'other'

export function classifyCardFailure(err: unknown): CardFailure {
  switch ((err as { code?: unknown })?.code) {
    case 'ERR_WEBEID_EXTENSION_UNAVAILABLE':
      return 'extensionMissing'
    case 'ERR_WEBEID_NATIVE_UNAVAILABLE':
    case 'ERR_WEBEID_NATIVE_FATAL':
      return 'notReady'
    default:
      return 'other'
  }
}

// The message key of a failed card call.
export function cardFailureKey(err: unknown): string {
  const keys: Record<CardFailure, string> = {
    extensionMissing: 'signing.error.cardMissing',
    notReady: 'signing.error.cardNotReady',
    other: 'signing.error.card',
  }

  return keys[classifyCardFailure(err)]
}
