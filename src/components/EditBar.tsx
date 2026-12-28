import { useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router'
import { useBackCloses } from '../lib/backCloses'
import { DiscardDialog, useLeaveGuard } from './Discard'
import { DockSlot } from './note'
import { dismissToast } from './inplace'
import { tr } from '../i18n'

/**
 * Editing in place (PAGE-RULES 1.1): the page keeps its shape, the bottom bar gives way to Cancel and Save.
 *
 *   const edit = useEditMode()
 *   <AddButton onClick={edit.start}>Edit</AddButton>
 *   {edit.on && <form id="about" onChange={edit.touch} onSubmit={save}>…</form>}     // save() ends with edit.done()
 *   <EditBar edit={edit} form="about" />
 *
 * Back leaves editing first. Cancel, Back and leaving the page ask "Discard changes?" once something was changed.
 */
export interface EditMode { on: boolean; start: () => void; /** call on every change */ touch: () => void; /** saved: stop editing without asking */ done: () => void; cancel: () => void; dialog: React.ReactNode }
export function useEditMode(startOn = false): EditMode {
  const guard = useLeaveGuard()
  const [on, setOn] = useState(startOn), [changed, setChanged] = useState(false), [asking, setAsking] = useState<'back' | 'cancel' | null>(null)
  const done = () => { guard.release(); setChanged(false); setAsking(null); setOn(false) }
  const leave = (by: 'back' | 'cancel') => { if (changed) setAsking(by); else done() }
  // While it asks after a Back, that step is used up; "Keep editing" puts a new one in its place.
  useBackCloses(on && asking !== 'back', () => leave('back'))
  // On to another tab (the changes were given up, or there were none): that one isn't being edited.
  const { pathname, search } = useLocation(), here = `${pathname} ${new URLSearchParams(search).get('tab') ?? ''}`, was = useRef(here)
  useEffect(() => { if (was.current !== here) { was.current = here; done() } })
  return {
    on, done, cancel: () => leave('cancel'),
    start: () => { dismissToast(); setChanged(false); setOn(true) },
    touch: () => { guard.touch(); setChanged(true) },
    dialog: <><DiscardDialog open={!!asking} onKeep={() => setAsking(null)} onDiscard={done} /></>,
  }
}

/** Cancel and Save, in the bottom bar's place. Always render it: it also holds the question. */
export function EditBar({ edit, form, disabled, save }: { edit: EditMode; /** id of the form Save sends */ form: string; disabled?: boolean; /** other words on Save */ save?: string }) {
  const slot = useContext(DockSlot)
  return <>
    {edit.on && slot && createPortal(
      <div className="flex gap-2.5 py-1">
        <button type="button" data-savebar className="btn choice !flex-none !px-4 !font-semibold" onClick={edit.cancel}>{tr('Cancel')}</button>
        <button type="submit" form={form} disabled={disabled} className="btn btn-primary flex-1 !rounded-[10px]">{save ?? tr('Save')}</button>
      </div>, slot)}
    {edit.dialog}
  </>
}
