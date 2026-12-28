import { useEffect, useState, type FormEvent } from 'react'
import { today, type EngineSwap, type Vehicle } from '../db'
import { engineLines } from '../lib/engines'
import { deleteSwap, saveSwap } from '../lib/engineSwaps'
import { DateField, backChips } from './DatePicker'
import { Fact, FactRow } from './Facts'
import { Icon } from './Icon'
import { Sheet, showToast } from './inplace'
import { FormField, SaveButton } from './note'
import { typedMoney } from '../lib/typedMoney'
import { signFor } from '../lib/currency'
import { fmtDate, num, tr } from '../i18n'
import { milesOf, milesShown, typedMiles } from '../lib/typedMiles'

const day = (d: string) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' })

/** The engine that is in it now, then every earlier one (PAGE-RULES 3, X6). */
export function EnginesSheet({ v, open, onClose, onChange }: { v: Vehicle; open: boolean; onClose: () => void; onChange: () => void }) {
  const unit = v.unit === 'km' ? tr('Km') : tr('Miles')
  return (
    <Sheet open={open} title={tr('Engines')} onClose={onClose}>
      <div className="-mt-3">{engineLines(v).map((e) => (
        <FactRow key={e.id}>
          <Fact wide label={e.id === 'now' ? tr('Now') : [e.first ? tr('First engine') : tr('Earlier engine'), tr('out {date}', { date: day(e.out!) })].join(', ')}
            value={e.number ?? tr('No number yet')} />
          <Fact label={unit} value={e.miles != null ? <span className="tabular">{num(e.miles)}</span> : tr('Not known')} />
        </FactRow>
      ))}</div>
      <button type="button" className="choice w-full !min-h-12 mt-3" onClick={onChange}>{tr('Engine changed')}</button>
    </Sheet>
  )
}


/** A new engine went in, or a record of one is corrected (X10). */
export function EngineChangedSheet({ v, swap, open, onClose }: { v: Vehicle; /** the record to correct */ swap?: EngineSwap; open: boolean; onClose: () => void }) {
  const [on, setOn] = useState(today()), [display, setDisplay] = useState(''), [had, setHad] = useState(''), [number, setNumber] = useState(''), [cost, setCost] = useState('')
  useEffect(() => {
    if (!open) return
    setOn(swap?.day ?? today()); setDisplay(String(swap?.display ?? v.mileage ?? '')); setHad(swap ? String(swap.engineHad) : ''); setNumber(swap?.number ?? ''); setCost(swap?.cost == null ? '' : Number.isInteger(swap.cost) ? String(swap.cost) : swap.cost.toFixed(2))
  }, [open, swap?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const km = v.unit === 'km'
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!had || !display) return
    const undo = await saveSwap(v.id, { day: on, display: milesOf(display)!, engineHad: milesOf(had)!, number: number.trim() || undefined, cost: cost ? Number(cost) : undefined }, swap?.id)
    onClose()
    showToast(swap ? tr('Saved') : tr('Engine changed'), undo)
  }
  async function remove() {
    if (!swap) return
    const undo = await deleteSwap(v.id, swap.id)
    onClose()
    showToast(tr('Deleted'), undo)
  }
  return (
    <Sheet open={open} title={tr('Engine changed')} onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-3">
        <DateField label={tr('Date')} value={on} max={today()} quick={backChips()} onChange={(d) => { if (d) setOn(d) }} />
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-3 items-end">
          <FormField label={km ? tr('Display said, km') : tr('Display said')}><input className="box tabular" inputMode="numeric" value={milesShown(display)} onChange={(e) => setDisplay(typedMiles(e.target.value))} /></FormField>
          <FormField label={tr('New engine had done')}><input className="box tabular" inputMode="numeric" placeholder={km ? 'km' : tr('miles')} value={milesShown(had)} onChange={(e) => setHad(typedMiles(e.target.value))} /></FormField>
          <FormField label={tr('Engine number')}><input className="box" autoCapitalize="characters" autoComplete="off" placeholder={tr('Optional')} value={number} onChange={(e) => setNumber(e.target.value)} /></FormField>
          <FormField label={tr('Cost ({c})', { c: signFor(v) })}><input className="box tabular" inputMode="decimal" placeholder={tr('Optional')} value={cost} onChange={(e) => setCost(typedMoney(e.target.value))} /></FormField>
        </div>
        <SaveButton disabled={!had || !display} />
        {swap && <button type="button" className="link-btn self-start !text-error" onClick={() => void remove()}><Icon name="trash" size={20} />{tr('Delete')}</button>}
      </form>
    </Sheet>
  )
}
