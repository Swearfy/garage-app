import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now, today, type ExtraSpend } from '../db'
import { TopBar, Field, ConfirmDialog, Segmented } from '../components/ui'
import { tr } from '../i18n'
import { useDiscardGuard } from '../lib/discardGuard'

type Kind = ExtraSpend['kind']
const kinds: { value: Kind; label: string }[] = [
  { value: 'Parts', label: tr('Parts') }, { value: 'Tools', label: tr('Tools') },
  { value: 'Garage work', label: tr('Garage') }, { value: 'Bills', label: tr('Bills') },
]

/** Mark (review #1): log a one-off cost without making a job, e.g. chain lube or a garage bill. */
export function CostEditPage() {
  const guard = useDiscardGuard() // Mark (Anya S2)
  const { id } = useParams()
  const nav = useNavigate()
  const existing = useLiveQuery(() => (id ? db.spends.get(id) : undefined), [id])
  const vehicles = useLiveQuery(() => db.vehicles.orderBy('nickname').toArray(), [])
  const projects = useLiveQuery(() => db.projects.toArray(), [])
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState(today())
  const [kind, setKind] = useState<Kind>('Parts')
  const [vehicleId, setVehicleId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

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
    nav('/spending', { replace: true })
  }

  return (
    <>
      <TopBar title={id ? tr("Edit cost") : tr("Add a cost")} back="/spending" search={false} />
      <form onInput={guard.touch} onChange={guard.touch} onSubmit={(e) => { guard.release(); void save(e) }} className="px-4 pb-8">
        {guard.dialog}
        <Field label={tr('What was it?')} hint={tr('For example: chain lube, garage bill for brakes.')}>
          <input className="input w-full" required value={label} onChange={(e) => setLabel(e.target.value)} autoFocus={!id} />
        </Field>
        <Field label={tr('Amount in £')}>
          <input className="input w-full tabular" required inputMode="decimal" type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label={tr('Date')}>
          <input className="input w-full" type="date" required value={day} max={today()} onChange={(e) => setDay(e.target.value)} />
        </Field>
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
        <div className="flex flex-wrap gap-2 mt-2">
          <button type="submit" className="btn btn-primary min-h-12">{tr('Save cost')}</button>
          {id && <button type="button" className="btn btn-ghost text-error min-h-12" onClick={() => setConfirmDelete(true)}>{tr('Delete')}</button>}
        </div>
      </form>
      <ConfirmDialog open={confirmDelete} title={tr('Delete this cost?')} text={tr('It comes off your spending totals.')} confirm="Delete"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => { guard.release(); if (id) await db.spends.delete(id); nav('/spending', { replace: true }) }} />
    </>
  )
}
