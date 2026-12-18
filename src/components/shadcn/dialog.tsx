import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import * as AlertPrimitive from '@radix-ui/react-alert-dialog'
import { cn } from '../../lib/utils'
import { useBackCloses } from '../../lib/backCloses'
import { useScrollLock } from '../../lib/scrollLock'

/*
 * shadcn/ui Dialog and AlertDialog (copied in, step 1). Radix underneath; daisy tokens on top so the look is unchanged.
 * AlertDialog is for the one question we still ask (delete a vehicle): it can't be dismissed by tapping outside.
 */
const box = 'fixed left-1/2 top-1/2 z-40 w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 max-h-[85dvh] overflow-y-auto rounded-[28px] bg-base-200 p-6 outline-none focus:outline-none focus-visible:outline-none'
const overlay = 'fixed inset-0 z-40 bg-black/60'

export function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  useBackCloses(props.open, () => props.onOpenChange?.(false))
  useScrollLock(!!props.open)
  return <DialogPrimitive.Root modal={false} {...props} />
}
export function DialogContent({ className, children, title, ...props }: React.ComponentProps<typeof DialogPrimitive.Content> & { title: string }) {
  return (
    <DialogPrimitive.Portal>
      <div aria-hidden className={overlay} />
      <DialogPrimitive.Content aria-describedby={undefined} className={cn(box, className)} {...props}>
        <DialogPrimitive.Title className="text-xl font-bold mb-2">{title}</DialogPrimitive.Title>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export function AlertDialog(props: React.ComponentProps<typeof AlertPrimitive.Root>) {
  useBackCloses(props.open, () => props.onOpenChange?.(false))
  return <AlertPrimitive.Root {...props} />
}
/** Without the Back-closes behaviour, for dialogs that a blocked navigation opens. */
export const AlertDialogRoot = AlertPrimitive.Root
export const AlertDialogCancel = AlertPrimitive.Cancel
export const AlertDialogAction = AlertPrimitive.Action
export function AlertDialogContent({ className, children, title, description, ...props }: React.ComponentProps<typeof AlertPrimitive.Content> & { title: string; description: string }) {
  return (
    <AlertPrimitive.Portal>
      <AlertPrimitive.Overlay className={overlay} />
      <AlertPrimitive.Content className={cn(box, className)} {...props}>
        <AlertPrimitive.Title className="text-xl font-bold mb-2">{title}</AlertPrimitive.Title>
        <AlertPrimitive.Description>{description}</AlertPrimitive.Description>
        {children}
      </AlertPrimitive.Content>
    </AlertPrimitive.Portal>
  )
}
