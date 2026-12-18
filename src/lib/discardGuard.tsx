import { useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import { AlertDialogRoot as AlertDialog, AlertDialogContent } from '../components/shadcn/dialog'
import { tr } from '../i18n'

/**
 * Mark (Anya S2): leaving an Edit page with unsaved typing asks first ("Discard changes?").
 * Until the Edit pages are replaced by edit-in-place. Put touch on the form's onInput and call release()
 * when saving or deleting, so those never ask.
 */
export function useDiscardGuard() {
  const dirty = useRef(false)
  const [, rerender] = useState(0)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty.current && currentLocation.pathname !== nextLocation.pathname)
  const touch = () => { if (!dirty.current) { dirty.current = true; rerender((n) => n + 1) } }
  const release = () => { dirty.current = false }
  const dialog = (
    <AlertDialog open={blocker.state === 'blocked'} onOpenChange={(o) => { if (!o && blocker.state === 'blocked') blocker.reset() }}>
      <AlertDialogContent title={tr('Discard changes?')} description={tr("What you typed here hasn't been saved.")}>
        <div className="flex flex-wrap gap-2 justify-end mt-4">
          {/* Anya AN20: the safe choice is the prominent one. */}
          <button type="button" className="btn btn-tonal min-h-11" onClick={() => { dirty.current = false; blocker.proceed?.() }}>{tr('Discard')}</button>
          <button type="button" className="btn btn-primary min-h-11" onClick={() => blocker.reset?.()}>{tr('Keep editing')}</button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
  return { touch, release, dialog }
}
