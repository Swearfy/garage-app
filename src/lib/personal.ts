import type { ComponentType } from 'react'

/**
 * Mark: the owner's own vehicles, regs, tools list, photo and one-off fixes live in src/personal/ and
 * public/personal/, which are gitignored. GitHub (and its Pages build) never has them, so the public app starts empty.
 * Locally, and in the Claude preview, the folder is there and everything works as before.
 */
export interface PersonalModule {
  fillFromNotes(): Promise<boolean>
  applyReminderFixes(): Promise<void>
  ImportPage: ComponentType
}

const found = import.meta.env.VITE_PUBLIC_BUILD ? {} : import.meta.glob<{ default: PersonalModule }>('../personal/index.ts')
/** True when this copy has the owner's own notes (shows "Bring in my notes"). */
export const hasPersonal = Object.keys(found).length > 0
export async function loadPersonal(): Promise<PersonalModule | null> {
  const load = Object.values(found)[0]
  return load ? (await load()).default : null
}
