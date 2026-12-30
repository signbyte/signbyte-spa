interface ListedFile {
  name: string
  notSignedByAll?: boolean
  holdsUnsignedFile?: boolean
}

// Files that not everybody has signed: not every signature of the container covers
// them, or they are signed containers themselves and hold such a file. The service
// says which; a service that says nothing means that nothing is marked.
export function markedNames(files?: readonly ListedFile[]): string[] {
  return (files ?? []).filter((f) => f.notSignedByAll).map((f) => f.name)
}

// Those of the marked files that are marked for what is inside them.
export function namesMarkedInside(files?: readonly ListedFile[]): string[] {
  return (files ?? []).filter((f) => f.notSignedByAll && f.holdsUnsignedFile).map((f) => f.name)
}

// Marked files by what is said of them: a file itself, or what is inside it.
export function partMarked(files: readonly string[], inside: readonly string[] = []): { own: string[]; inside: string[] } {
  return { own: files.filter((f) => !inside.includes(f)), inside: files.filter((f) => inside.includes(f)) }
}

// A file's name as it is shown. A direction control in it would turn the sentence
// around it, so each is replaced by the replacement character. What is sent to a
// service stays the name as it is.
export function shownName(name: string): string {
  return name.replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '\uFFFD')
}

// The reason a signing is refused with when such a file was not confirmed.
export const FILES_NOT_SIGNED_BY_ALL = 'err:signing:filesNotSignedByAll'
