import * as React from 'react'
import * as SheetPrimitive from '@radix-ui/react-dialog'
import { cn } from '../../lib/utils'
import { Icon } from '../Icon'
import { useBackCloses } from '../../lib/backCloses'
import { useScrollLock } from '../../lib/scrollLock'

/*
 * shadcn/ui Sheet (copied in, step 1 of the move; user OK 18 Dec 10:06). Radix Dialog underneath: focus trap,
 * focus returns to the opener, Escape closes, page scroll locked, labelled for screen readers.
 * Styled with our own daisy tokens (Anya's Night themes), not shadcn's colour variables. Bottom side only for now.
 */
export function Sheet(props: React.ComponentProps<typeof SheetPrimitive.Root>) {
  useBackCloses(props.open, () => props.onOpenChange?.(false))
  useScrollLock(!!props.open)
  // Not modal: Radix's modal mode locks wheel scrolling and sets pointer-events:none on the page, which broke
  // dropdowns and the mouse wheel inside sheets. The overlay and our own scroll lock do the same job.
  return <SheetPrimitive.Root modal={false} {...props} />
}
export const SheetTrigger = SheetPrimitive.Trigger
export const SheetClose = SheetPrimitive.Close

export function SheetContent({ className, children, title, description, ...props }: React.ComponentProps<typeof SheetPrimitive.Content> & { title: string; description?: string }) {
  return (
    <SheetPrimitive.Portal>
      <div aria-hidden data-sheet-overlay className="fixed inset-0 z-30 bg-black/60" />
      <SheetPrimitive.Content
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={cn('fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-2xl max-h-[85dvh] overflow-y-auto bg-base-200 rounded-t-[20px] p-4 pb-[calc(16px+env(safe-area-inset-bottom))] outline-none focus:outline-none focus-visible:outline-none', className)}
        {...props}>
        <div className="flex items-center gap-3 mb-2">
          <SheetPrimitive.Title className="flex-1 text-xl font-bold">{title}</SheetPrimitive.Title>
          <SheetPrimitive.Close className="btn btn-ghost btn-circle" aria-label="Close"><Icon name="close" /></SheetPrimitive.Close>
        </div>
        {description && <SheetPrimitive.Description className="text-muted mb-2">{description}</SheetPrimitive.Description>}
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}
