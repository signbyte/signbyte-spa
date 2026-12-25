import { describe, it, expect } from 'vitest'
import { fileKindKey } from './file-kind'

describe('fileKindKey', () => {
  it.each([
    ['a.pdf', 'application/pdf', 'hub.kind.pdf'],
    ['scan', 'application/pdf', 'hub.kind.pdf'],
    ['a.ASICE', 'application/octet-stream', 'hub.kind.container'],
    ['bundle', 'application/vnd.etsi.asic-e+zip', 'hub.kind.container'],
    ['offer.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'fileKind.word'],
    ['sums.xlsx', '', 'fileKind.spreadsheet'],
    ['notes.txt', 'application/octet-stream', 'fileKind.text'],
    ['notes', 'text/plain', 'fileKind.text'],
    ['photo.jpg', '', 'fileKind.image'],
    ['data.bin', 'application/octet-stream', 'fileKind.file'],
    ['x.constructor', '', 'fileKind.file'],
  ])('%s (%s) is %s', (name, mime, key) => {
    expect(fileKindKey(name, mime)).toBe(key)
  })
})
