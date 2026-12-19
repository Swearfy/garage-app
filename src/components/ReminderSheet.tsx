import { openForm } from './FormSheet'

/**
 * Mark (19 Dec, Anya's redesign): tapping a reminder opens the same one-screen sheet as adding one
 * (ReminderForm in FormSheetHost). The old quick-view sheet with "More details" is gone.
 */
export function openReminder(id: string | null) { openForm(id ? { kind: 'reminder', id } : null) }
