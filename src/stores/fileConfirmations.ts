import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useSessionStore } from '@/stores/session'

// Which files a person has said they will sign although not everybody has signed
// them, so that they are not asked twice. Held in memory only, while the page is
// open, and per person: another sign-in in the same page is asked for itself.
export const useFileConfirmationsStore = defineStore('fileConfirmations', () => {
  const session = useSessionStore()
  const answers = ref(new Map<string, string[]>())

  const key = (documentId: string) => JSON.stringify([session.identity?.sub ?? '', documentId])

  // One document is addressed by several ids (its head, its root): the answer is
  // kept under each one the caller knows.
  function confirm(documentIds: string[], files: string[]): void {
    for (const id of documentIds) answers.value.set(key(id), [...files])
  }

  function isConfirmed(documentIds: string[], files: string[]): boolean {
    return documentIds.some((id) => {
      const confirmed = answers.value.get(key(id))

      return Boolean(confirmed) && files.every((f) => confirmed!.includes(f))
    })
  }

  // A file taken out of a draft: another one of its name is asked about anew.
  function withdraw(documentId: string, file: string): void {
    const confirmed = answers.value.get(key(documentId))
    if (confirmed) answers.value.set(key(documentId), confirmed.filter((f) => f !== file))
  }

  return { confirm, isConfirmed, withdraw }
})
