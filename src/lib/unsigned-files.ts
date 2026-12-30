// Files of a signed container that not every one of its signatures covers. The
// service says which; a service that says nothing means that nothing is marked.
export function markedNames(files?: readonly { name: string; notSignedByAll?: boolean }[]): string[] {
  return (files ?? []).filter((f) => f.notSignedByAll).map((f) => f.name)
}

// A file's name as it is shown. A direction control in it would turn the sentence
// around it, so each is replaced by the replacement character. What is sent to a
// service stays the name as it is.
export function shownName(name: string): string {
  return name.replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '\uFFFD')
}

// The reason a signing is refused with when such a file was not confirmed.
export const FILES_NOT_SIGNED_BY_ALL = 'err:signing:filesNotSignedByAll'
