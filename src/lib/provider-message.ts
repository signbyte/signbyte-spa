import { ApiError } from '@/lib/api'

// The provider's own message on a refused signing request: the problem's detail on
// an err:signing:* code, which the portal API passes on only when it is meant for
// the person. authCertificateRequired is the portal API's own answer, never theirs.
export function providerMessageOf(err: unknown): string {
  if (!(err instanceof ApiError) || !err.code?.startsWith('err:signing:')) return ''
  if (err.code === 'err:signing:authCertificateRequired') return ''
  const detail = (err.body as { detail?: unknown } | null)?.detail

  return typeof detail === 'string' ? detail : ''
}
