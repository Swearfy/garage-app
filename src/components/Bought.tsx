import { useState, type FormEvent } from 'react'
import { db, gbp, now } from '../db'
import { amountText, perUnit, tickLine, type ShopLine, type Ticked, type Undo } from '../lib/stuff'
import { showToast, Sheet } from './inplace'
import { PlaceField } from './PlaceField'
import { FormField, SaveButton } from './note'
import { typedMoney } from '../lib/typedMoney'
import { currencySign, tr } from '../i18n'

/**
 * Buying (PAGE-RULES part 2, screen Z5). A tick buys at once; the message offers Undo, and "Add price" or "Edit",
 * which opens the numbers. Saving them undoes the tick and ticks again with what was typed.
 */
interface Open { line: ShopLine; tick: Ticked; extra?: Undo; each: boolean; unit?: string; counted: boolean; where: string }

const num = (s: string) => Number(s.replace(',', '.'))
const clean = (s: string) => s.replace(/[^\d.,]/g, '')

function message(name: string, t: Ticked) {
  const cost = t.total != null ? gbp(t.total) : ''
  return tr('Bought: {x}', { x: [t.needs.length > 1 ? tr('{x}, for {n} projects', { x: `${amountText(t.amount)} x ${name}`, n: t.needs.length }) : name, cost].filter(Boolean).join(', ') })
}

export function useBought() {
  const [open, setOpen] = useState<Open>()

  function say(line: ShopLine, tick: Ticked, extra?: Undo) {
    const undo = async () => { await tick(); await extra?.() }
    showToast(message(line.name, tick), undo, tick.itemId ? { label: tick.total == null ? tr('Add price') : tr('Edit'), onClick: () => void show(line, tick, extra) } : undefined)
  }
  async function show(line: ShopLine, tick: Ticked, extra?: Undo) {
    const item = await db.tools.get(tick.itemId!)
    if (!item) return
    const counted = item.kind === 'material' || !!item.part
    setOpen({ line, tick, extra, counted, each: perUnit(item) || (!counted && tick.amount > 1), unit: item.unit === 'pcs' ? undefined : item.unit, where: item.where ?? '' })
  }
  /** `paid`: the total typed, null when there isn't one, left out to use the prices already known. */
  async function buy(line: ShopLine, paid?: number | null, extra?: Undo) {
    say(line, await tickLine(line, paid), extra)
  }
  const sheet = <Sheet open={!!open} title={open ? tr('Bought, {x}', { x: open.line.name }) : ''} onClose={() => setOpen(undefined)}>
    {open && <Numbers o={open} onSave={async (amount, total, where) => {
      setOpen(undefined)
      await open.tick()
      const tick = await tickLine(open.line, total, open.counted ? amount : undefined)
      if (tick.itemId && where !== open.where) await db.tools.update(tick.itemId, { where: where || undefined, updatedAt: now() })
      say(open.line, tick, open.extra)
    }} />}
  </Sheet>
  return { buy, sheet }
}

function Numbers({ o, onSave }: { o: Open; onSave: (amount: number, total: number | null, where: string) => Promise<void> }) {
  const start = o.tick.total
  const divides = o.each && start != null && o.tick.amount > 1 && Math.abs(Number((start / o.tick.amount).toFixed(2)) * o.tick.amount - start) < 0.005
  const [much, setMuch] = useState(String(o.tick.amount))
  const [price, setPrice] = useState(start == null ? '' : String(Number((divides ? start / o.tick.amount : start).toFixed(2))))
  const [typed, setTyped] = useState(false)
  const [where, setWhere] = useState(o.where)
  // Is the number for one, or for the lot? A £6 box of 200 screws starts as the lot.
  const [by, setBy] = useState<'each' | 'all'>(start == null || divides || o.tick.amount <= 1 ? 'each' : 'all')
  const amount = o.counted ? num(much) : o.tick.amount
  const several = o.each && amount > 1
  const each = several && by === 'each'
  // An untouched price keeps the exact total, so £10 for 3 doesn't turn into £9.99.
  const total = price.trim() === '' ? null : !typed && amount === o.tick.amount ? start ?? null : Number((num(price) * (each ? amount : 1)).toFixed(2))
  function swap(to: 'each' | 'all') {
    // A number not typed yet is converted; a typed one is what they read off the receipt, so it stays.
    if (!typed && start != null) setPrice(String(Number((to === 'each' ? start / o.tick.amount : start).toFixed(2))))
    setBy(to)
  }
  function save(e: FormEvent) {
    e.preventDefault()
    if (amount > 0) void onSave(amount, total, where.trim())
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className={o.counted ? 'grid grid-cols-2 gap-2 items-end' : ''}>
        {o.counted && <FormField label={o.unit ? `${tr('How much')} (${o.unit})` : tr('How much')}><input className="box tabular" inputMode="decimal" value={much} onChange={(e) => setMuch(clean(e.target.value))} /></FormField>}
        <FormField label={`${each ? tr('Price each') : several ? tr('Price for all') : tr('Price')} (${currencySign()})`}><input className="box tabular" inputMode="decimal" autoFocus={start == null} value={price} onChange={(e) => { setTyped(true); setPrice(typedMoney(e.target.value)) }} /></FormField>
      </div>
      {several && <div role="group" aria-label={tr('Price')} className="flex gap-2">
        {(['each', 'all'] as const).map((v) => <button key={v} type="button" className="choice" aria-pressed={by === v} onClick={() => swap(v)}>{v === 'each' ? tr('Price each') : tr('Price for all')}</button>)}
      </div>}
      {each && total != null && <p className="font-semibold tabular">{tr('{x} in total', { x: gbp(total) })}</p>}
      {o.counted && o.tick.needs.length > 0 && <p className="text-[15px] text-muted">{o.tick.needs.map((n) => tr('{x} needs {n}', { x: n.title, n: amountText(n.qty, o.unit) })).join(', ')}.</p>}
      <PlaceField label={tr('Where')} placeholder={tr('Where you keep it')} value={where} onChange={setWhere} />
      <SaveButton>{tr('Save')}</SaveButton>
    </form>
  )
}
