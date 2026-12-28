import { useCallback, useEffect, useState } from 'react'
import { useBlocker } from 'react-router'
import { AlertDialogRoot as AlertDialog, AlertDialogContent } from './shadcn/dialog'
import { tr } from '../i18n'

/** "Discard changes?" The safe choice is the prominent one. */
export function DiscardDialog({ open, onKeep, onDiscard }: { open: boolean; onKeep: () => void; onDiscard: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) onKeep() }}>
      <AlertDialogContent title={tr('Discard changes?')} description={tr("What you typed here hasn't been saved.")}>
        <div className="flex flex-wrap gap-2 justify-end mt-4">
          <button type="button" className="btn btn-tonal min-h-11" onClick={onDiscard}>{tr('Discard')}</button>
          <button type="button" className="btn btn-primary min-h-11" onClick={onKeep}>{tr('Keep editing')}</button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Every form on the page with something typed in it. React Router asks only the last blocker it was given, so the whole app shares one (LeaveGuard). */
const typed = new Set<object>()

export const somethingTyped = () => typed.size > 0

/** For forms in a page: leaving with something typed asks first. Call touch() on a change, release() just before saving. */
export function useLeaveGuard() {
  const [me] = useState(() => ({}))
  useEffect(() => () => { typed.delete(me) }, [me])
  return { touch: () => { typed.add(me) }, release: () => { typed.delete(me) } }
}

/** The one question for all of them. In Layout, once. */
export function LeaveGuard() {
  const blocker = useBlocker(useCallback(({ currentLocation: a, nextLocation: b }: { currentLocation: { pathname: string; search: string }; nextLocation: { pathname: string; search: string } }) =>
    typed.size > 0 && (a.pathname !== b.pathname || a.search !== b.search), []))
  return <DiscardDialog open={blocker.state === 'blocked'} onKeep={() => blocker.reset?.()} onDiscard={() => { typed.clear(); blocker.proceed?.() }} />
}
