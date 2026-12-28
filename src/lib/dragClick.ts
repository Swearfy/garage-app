/** Letting go of a dragged line with a mouse still clicks it, which would open its link. Call this when a drag ends. */
export function noClickAfterDrag() {
  const stop = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation() }
  addEventListener('click', stop, { capture: true })
  setTimeout(() => removeEventListener('click', stop, { capture: true }), 80)
}
