import { keepDeleted } from '../lib/bin'
import { useEffect, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { vehicleCurrency } from '../lib/currency'
import { db, newId, now, today, type ExtraSpend } from '../db'
import { FormField, PickField, SaveButton } from './note'
import { Icon } from './Icon'
import { showToast } from './inplace'
import type { FormProps } from './FormSheet'
import { tr, CURRENCIES } from '../i18n'
import { DateField, backChips } from './DatePicker'
import { spendKindName, spendKinds } from '../lib/spending'
import { typedMoney } from '../lib/typedMoney'
import { finished } from '../lib/stuff'

type Kind = ExtraSpend['kind']

/** A cost that isn't a part on a project: a garage bill, chain lube. */
export function CostForm({ id, q, done, guard }: FormProps) {
  const existing = useLiveQuery(() => (id ? db.spends.get(id) : undefined), [id])
  const vehicles = useLiveQuery(() => db.vehicles.orderBy('nickname').toArray(), [])
  const projects = useLiveQuery(() => db.jobs.toArray(), [])
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState(today())
  const [kind, setKind] = useState<Kind>('Parts')
  const [vehicleId, setVehicleId] = useState(q.vehicle ?? '')
  const [projectId, setProjectId] = useState(q.project ?? '')

  useEffect(() => {
    if (!existing) return
    setLabel(existing.label); setAmount(String(existing.amount)); setDay(existing.day); setKind(existing.kind)
    setVehicleId(existing.vehicleId ?? ''); setProjectId(existing.projectId ?? '')
  }, [existing])

  // Finished projects only when this cost already belongs to one.
  const choices = (projects ?? []).filter((p) => p.vehicleId === (vehicleId || undefined) && (!finished(p) || p.id === projectId)).sort((a, b) => a.title.localeCompare(b.title))

  async function save(e: FormEvent) {
    e.preventDefault()
    const n = Number(amount)
    if (!label.trim() || !(n > 0)) return
    const project = projects?.find((p) => p.id === projectId)
    const rec: ExtraSpend = {
      id: existing?.id ?? newId(), label: label.trim(), amount: n, day, kind,
      vehicleId: vehicleId || project?.vehicleId || undefined, projectId: projectId || undefined,
      createdAt: existing?.createdAt ?? now(), updatedAt: now(),
    }
    const before = existing
    await db.spends.put(rec)
    done()
    showToast(id ? tr('Saved') : tr('Cost added'), () => (before ? db.spends.put(before) : db.spends.delete(rec.id)))
  }
  async function remove() {
    if (!existing) return
    const before = existing
    guard.release(); done()
    await keepDeleted('expense', before.label, [{ table: 'spends', value: before }])
    await db.spends.delete(before.id)
    showToast(tr('Deleted'), () => db.spends.put({ ...before, updatedAt: now() }))
  }

  return (
    <form onSubmit={(e) => { guard.release(); void save(e) }} className="flex flex-col gap-4 pb-2">
      <FormField label={tr('What was it?')}><input className="box" placeholder={tr('e.g. Chain lube')} value={label} onChange={(e) => { guard.touch(); setLabel(e.target.value) }} /></FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label={tr('Amount ({c})', { c: CURRENCIES.find((c) => c.value === vehicleCurrency(vehicles?.find((v) => v.id === vehicleId)))!.label })}><input className="box tabular" inputMode="decimal" value={amount} onChange={(e) => { guard.touch(); setAmount(typedMoney(e.target.value)) }} /></FormField>
        <DateField label={tr('Date')} value={day || undefined} max={today()} onChange={(d) => { if (d) { guard.touch(); setDay(d) } }} quick={backChips()} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <PickField label={tr('Vehicle')} value={vehicleId} options={[{ value: '', label: tr('None') }, ...(vehicles ?? []).map((v) => ({ value: v.id, label: v.nickname }))]} onPick={(x) => { guard.touch(); setVehicleId(x); setProjectId('') }} />
        <PickField<Kind> label={tr('Type')} value={kind} options={spendKinds.map((k) => ({ value: k, label: spendKindName[k] }))} onPick={(k) => { guard.touch(); setKind(k) }} />
      </div>
      {choices.length > 0 && (
        <FormField label={tr('Project')}>
          <select className="box" value={projectId} onChange={(e) => { guard.touch(); setProjectId(e.target.value) }}>
            <option value="">{tr('No project')}</option>
            {choices.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </FormField>
      )}
      <div className="flex flex-col gap-2">
        <SaveButton disabled={!label.trim() || !(Number(amount) > 0)} />
        {id && <button type="button" className="link-btn self-start !text-error" onClick={() => void remove()}><Icon name="trash" size={20} />{tr('Delete')}</button>}
      </div>
    </form>
  )
}
