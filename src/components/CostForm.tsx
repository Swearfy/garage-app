import { useEffect, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, today, type ExtraSpend } from '../db'
import { Field, Segmented } from './ui'
import { showToast } from './inplace'
import type { FormProps } from './FormSheet'
import { tr } from '../i18n'
import { DateField, backChips } from './DatePicker'

type Kind = ExtraSpend['kind']
const kinds: { value: Kind; label: string }[] = [
  { value: 'Parts', label: tr('Parts') }, { value: 'Tools', label: tr('Tools') },
  { value: 'Garage work', label: tr('Garage') }, { value: 'Bills', label: tr('Bills') },
]

/** Mark (review #1): log a one-off cost (a sheet since 18 Dec, opened with openForm({ kind: 'cost' })) without making a job, e.g. chain lube or a garage bill. */
export function CostForm({ id, done, guard }: FormProps) {
  const existing = useLiveQuery(() => (id ? db.spends.get(id) : undefined), [id])
  const vehicles = useLiveQuery(() => db.vehicles.orderBy('nickname').toArray(), [])
  const projects = useLiveQuery(() => db.projects.toArray(), [])
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState(today())
  const [kind, setKind] = useState<Kind>('Parts')
  const [vehicleId, setVehicleId] = useState('')
  const [projectId, setProjectId] = useState('')

  useEffect(() => {
    if (!existing) return
    setLabel(existing.label); setAmount(String(existing.amount)); setDay(existing.day); setKind(existing.kind)
    setVehicleId(existing.vehicleId ?? ''); setProjectId(existing.projectId ?? '')
  }, [existing])

  const vehicleProjects = (projects ?? []).filter((p) => !vehicleId || p.vehicleId === vehicleId)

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
    await db.spends.put(rec)
    done()
    showToast(id ? tr('Saved') : tr('Cost added'))
  }
  async function remove() {
    if (!existing) return
    const before = existing
    guard.release(); done()
    await db.spends.delete(before.id)
    showToast(tr('Deleted'), () => db.spends.put({ ...before, updatedAt: now() }))
  }

  return (
    <>
      <form onInput={guard.touch} onChange={guard.touch} onSubmit={(e) => { guard.release(); void save(e) }} className="pb-2">
        <Field label={tr('What was it?')} hint={tr('For example: chain lube, garage bill for brakes.')}>
          <input className="input w-full" required value={label} onChange={(e) => setLabel(e.target.value)}  />
        </Field>
        <Field label={tr('Amount in £')}>
          <input className="input w-full tabular" required inputMode="decimal" type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <DateField label={tr('Date')} value={day || undefined} max={today()} onChange={(d) => { if (d) setDay(d) }} quick={backChips()} />
        <div className="-mx-4 mb-2"><Segmented label={tr('Type')} value={kind} onChange={setKind} options={kinds} /></div>
        <Field label={tr('Vehicle')} hint={tr('Optional.')}>
          <select className="select w-full" value={vehicleId} onChange={(e) => { setVehicleId(e.target.value); setProjectId('') }}>
            <option value="">{tr('No vehicle')}</option>
            {vehicles?.map((v) => <option key={v.id} value={v.id}>{v.nickname}</option>)}
          </select>
        </Field>
        {vehicleProjects.length > 0 && (
          <Field label={tr('Project')} hint={tr('Optional. Counts in that project\'s costs.')}>
            <select className="select w-full" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">{tr('No project')}</option>
              {vehicleProjects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </Field>
        )}
        <div className="flex flex-wrap gap-[10px] mt-2">
          <button type="submit" className="btn btn-primary min-h-12">{tr('Save cost')}</button>
          {id && <button type="button" className="btn btn-ghost text-error min-h-12" onClick={() => void remove()}>{tr('Delete')}</button>}
        </div>
      </form>
    </>
  )
}
