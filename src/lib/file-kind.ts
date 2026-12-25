// The kind of a file in words a person knows, read from its ending and, where the
// name has none we know, from its media type. The media type itself is never shown.
// The answer is a message key.
const BY_ENDING = new Map<string, string>(Object.entries({
  pdf: 'hub.kind.pdf',
  asice: 'hub.kind.container',
  sce: 'hub.kind.container',
  asics: 'hub.kind.container',
  scs: 'hub.kind.container',
  edoc: 'hub.kind.container',
  bdoc: 'hub.kind.container',
  doc: 'fileKind.word',
  docx: 'fileKind.word',
  xls: 'fileKind.spreadsheet',
  xlsx: 'fileKind.spreadsheet',
  ods: 'fileKind.spreadsheet',
  txt: 'fileKind.text',
  odt: 'fileKind.text',
  rtf: 'fileKind.text',
  jpg: 'fileKind.image',
  jpeg: 'fileKind.image',
  png: 'fileKind.image',
  gif: 'fileKind.image',
  tif: 'fileKind.image',
  tiff: 'fileKind.image',
}))

export function fileKindKey(name: string, mime: string): string {
  if (mime === 'application/pdf') return 'hub.kind.pdf'
  const ending = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const known = BY_ENDING.get(ending)
  if (known) return known

  if (/asic-[es]\+zip$/.test(mime)) return 'hub.kind.container'
  if (/msword|wordprocessingml/.test(mime)) return 'fileKind.word'
  if (/ms-excel|spreadsheet/.test(mime)) return 'fileKind.spreadsheet'
  if (mime.startsWith('text/')) return 'fileKind.text'
  if (mime.startsWith('image/')) return 'fileKind.image'

  return 'fileKind.file'
}
