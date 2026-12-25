import { useI18n } from 'vue-i18n'

// The level codes a validation answer can carry, as the validation provider names
// them. Their words live in the language files under `level.<code>`.
export const LEVEL_CODES = [
  'QESIG',
  'QESEAL',
  'QES',
  'QES_EDL',
  'ADESIG_QC',
  'ADESEAL_QC',
  'ADES_QC',
  'ADESIG',
  'ADESEAL',
  'ADES',
  'NOT_ADES_QC_QSCD',
  'NOT_ADES_QC',
  'NOT_ADES',
  'NA',
] as const

// Put in front of a code when the level could not be confirmed.
const UNCONFIRMED = 'INDETERMINATE_'

function isLevelCode(code: string): boolean {
  return (LEVEL_CODES as readonly string[]).includes(code)
}

// What a person reads for a level: the words and then the code. A code without
// words (and a label stored before codes were kept) is shown as it is.
export function useLevelText(): (code?: string) => string {
  const { t } = useI18n()

  function words(code: string): string | null {
    if (isLevelCode(code)) return t(`level.${code}`)
    const rest = code.startsWith(UNCONFIRMED) ? code.slice(UNCONFIRMED.length) : ''
    // NA already says that nothing could be determined.
    if (rest === 'NA') return t('level.NA')
    if (isLevelCode(rest)) return t('level.notConfirmed', { words: t(`level.${rest}`) })

    return null
  }

  return (code) => {
    if (!code) return ''
    const known = words(code)

    return known ? `${known} · ${code}` : code
  }
}
