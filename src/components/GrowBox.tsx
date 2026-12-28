import { useEffect, useLayoutEffect, useRef, type ComponentProps, type RefObject } from 'react'

/** A text box for one line of words that grows when the words need more room. Enter saves, as in any one-line box. */
export function GrowBox({ box, onEnter, className = '', ...props }: Omit<ComponentProps<'textarea'>, 'ref' | 'rows' | 'value'> & { value: string; box?: RefObject<HTMLTextAreaElement | null>; /** instead of saving */ onEnter?: () => void }) {
  const own = useRef<HTMLTextAreaElement>(null), ref = box ?? own
  const fit = () => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
  }
  useLayoutEffect(fit, [ref, props.value])
  // Narrower or wider (a neighbour grew, the phone was turned): the words may need another line.
  useEffect(() => {
    let was = 0
    const watch = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w !== was) { was = w; fit() } })
    if (ref.current) watch.observe(ref.current)
    return () => watch.disconnect()
  }, [ref]) // eslint-disable-line react-hooks/exhaustive-deps
  return <textarea {...props} ref={ref} rows={1} className={`${className} block resize-none overflow-hidden leading-snug`}
    onChange={(e) => { if (/\n/.test(e.target.value)) e.target.value = e.target.value.replace(/\s*\n\s*/g, ' '); props.onChange?.(e) }}
    onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (onEnter) onEnter(); else e.currentTarget.form?.requestSubmit() } }} />
}
