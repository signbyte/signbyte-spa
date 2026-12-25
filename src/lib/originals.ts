// Whether a file is of a kind that can carry signatures of its own: a PDF or an
// ASiC-E container. Any other original is certainly without them.
export function canCarrySignatures(name: string, mime: string): boolean {
  return mime === 'application/pdf' || /asic/i.test(mime) || /\.(pdf|asice|edoc|sce)$/i.test(name)
}
