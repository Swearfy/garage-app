import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gbp, quickLookKeys, type QuickLookKey, type Vehicle, dayOf } from '../db'
import { matches, parseQuery } from '../lib/search'
import { amountText, buyLines, kindOf } from '../lib/stuff'
import { openReminder } from '../components/ReminderSheet'
import { Icon } from '../components/Icon'
import { Tap } from '../components/Tap'
import { flagWhen, NoteBody, NoteHeading, NoteRow } from '../components/note'
import { useBack } from '../lib/backStack'
import { dueText } from '../lib/dueText'
import { flagTitle } from '../lib/flags'
import { fixedTitle } from '../lib/history'
import { loadDue } from '../lib/reminders'
import { sheetRows } from '../lib/cardFigures'
import { num, shortDayFmt, tr, trv } from '../i18n'
import { numberWords } from '../lib/fits'

type Hit = { key: string; title: string; sub?: string; value?: string; to?: string; onClick?: () => void }
/** A figure asked for by name, shown straight away. `family` stops "oil" showing both the type and the amount. */
type Answer = { key: string; family?: string; label: string; value: string; words: string; to?: string; onClick?: () => void; unsure?: boolean; vehicle: Vehicle }
const MAX = 8

function answersFor(v: Vehicle, due: Awaited<ReturnType<typeof loadDue>>): Answer[] {
  const s = v.specs ?? {}
  const out: Answer[] = []
  const fig = (keys: QuickLookKey[], label: string, words: string, family?: string) => {
    const facts = keys.map((k) => s[k]).filter((f) => f?.value)
    if (!facts.length) return
    const value = keys[0] === 'tyreFront' || keys[0] === 'tyreRear'
      ? [s.tyreFront?.value && tr('Front {x}', { x: s.tyreFront.value }), s.tyreRear?.value && tr('Rear {x}', { x: s.tyreRear.value })].filter(Boolean).join(', ')
      : facts.map((f) => f!.value).join(', ')
    out.push({ key: `${v.id}-${keys[0]}`, family, label, value, words, to: `/garage/${v.id}`, unsure: facts.some((f) => !f!.confirmed), vehicle: v })
  }
  const word = (k: QuickLookKey) => quickLookKeys.find((x) => x[0] === k)![1]
  fig(['oilGrade', 'oilSpec'], tr('Oil type'), `oil type grade ulei tip ${word('oilGrade')} ${word('oilSpec')}`, 'oil')
  fig(['oilCapacity'], tr('Oil amount'), `oil amount capacity how much litres ulei cantitate ${word('oilCapacity')}`, 'oil')
  fig(['tyreFront', 'tyreRear'], tr('Tyre pressures'), 'tyre pressure psi anvelope presiune')
  fig(['wheelTorque'], tr('Wheel bolts'), 'wheel bolts torque nm roti cuplu')
  fig(['chainSlack'], tr('Chain slack'), 'chain slack lant')
  if (v.reg) out.push({ key: `${v.id}-reg`, label: tr('Number plate'), value: v.reg, words: 'number plate reg registration numar inmatriculare', to: `/garage/${v.id}`, vehicle: v })
  if (v.mileage != null) out.push({ key: `${v.id}-miles`, label: v.unit === 'km' ? tr('Km') : tr('Miles'), value: num(v.mileage), words: 'miles mileage km kilometri', to: `/garage/${v.id}/history`, vehicle: v })
  for (const { r, due: d } of due) {
    if (r.vehicleId !== v.id || r.off || (r.kind !== 'mot' && r.kind !== 'tax' && r.kind !== 'insurance')) continue
    out.push({ key: r.id, label: r.title, value: dueText(d, v.unit, true, r.snoozedUntil).text, words: `${r.kind} ${r.kind === 'mot' ? 'itp' : r.kind === 'tax' ? 'taxa rovinieta' : 'asigurare'}`, onClick: () => openReminder(r.id), vehicle: v })
  }
  return out
}

/** One search box over everything: figures first (a vehicle's oil type), then vehicles, projects, My stuff, To buy, car history. */
export function SearchPage() {
  const [q, setQ] = useState(() => sessionStorage.getItem('garage.search') ?? '')
  const back = useBack('/')
  const type = (v: string) => { setQ(v); sessionStorage.setItem('garage.search', v) }
  const query = parseQuery(q)
  const data = useLiveQuery(async () => ({
    vehicles: await db.vehicles.toArray(), jobs: await db.jobs.toArray(), tools: await db.tools.toArray(),
    specs: await db.specRows.toArray(), photos: (await db.photos.toArray()).filter((p) => p.jobId), reminders: await db.reminders.toArray(), flags: await db.flags.toArray(), due: await loadDue(),
  }), [])

  let answers: Answer[] = []
  let groups: { name: string; hits: Hit[] }[] = []
  if (data && query.words.length) {
    const vehicles = data.vehicles.filter((v) => !v.archived)
    const vName = (id?: string) => data.vehicles.find((v) => v.id === id)?.nickname
    const m = (...parts: (string | number | undefined | null)[]) => matches(query, ...parts)
    const found = vehicles.flatMap((v) => answersFor(v, data.due)).filter((a) =>
      // At least one word must be about the figure itself, so "polo" alone shows the vehicle, not all its numbers.
      m(a.label, a.words, a.vehicle.nickname, a.vehicle.make, a.vehicle.model) && query.words.some((alts) => matches({ words: [alts] }, a.label, a.words)))
    // "oil" means the type; the amount shows when the words ask for it.
    const typed = new Set(found.filter((a) => a.label === tr('Oil type')).map((a) => a.vehicle.id))
    answers = found.filter((a) => !(a.family === 'oil' && a.label !== tr('Oil type') && typed.has(a.vehicle.id))).slice(0, 8)

    const open = data.jobs.filter((j) => j.status !== 'Done' && j.status !== 'Dropped' && j.status !== 'Sent to a shop')
    const owned = data.tools.filter((t) => t.state === 'owned' && m(t.name, t.notes, t.ownedDetail, t.where, numberWords(t), t.lentTo?.name))
    const lines = buyLines(data.tools, data.jobs, data.vehicles).filter((l) => m(l.name, l.item?.notes, numberWords(l.item), l.job?.title))
    // On a vehicle's parts list only.
    const wanted = new Set(buyLines(data.tools, data.jobs, data.vehicles).map((l) => l.item?.id)), listed = data.tools.filter((t) => t.state === 'listed' && !wanted.has(t.id) && m(t.name, t.notes, numberWords(t)))
    const history = [
      ...data.jobs.filter((j) => (j.status === 'Done' || j.status === 'Sent to a shop') && m(j.title, j.notes, j.doneBy, vName(j.vehicleId), ...j.steps.map((x) => x.text)))
        .map((j) => ({ key: j.id, at: j.doneAt ?? dayOf(j.updatedAt), title: j.title, vid: j.vehicleId, reading: undefined as number | undefined, to: `/jobs/${j.id}` })),
      ...data.flags.filter((f) => f.sortedAt && f.vehicleId && m(f.text, vName(f.vehicleId))).map((f) => ({ key: `${f.id}-fixed`, at: dayOf(f.sortedAt!), title: fixedTitle(f), vid: f.vehicleId, reading: f.fixedReading, to: `/garage/${f.vehicleId}/history` })),
      ...data.reminders.flatMap((r) => (r.history ?? []).map((h, i) => ({ key: `${r.id}-${i}`, at: dayOf(h.at), title: h.title ?? r.title, vid: r.vehicleId, reading: h.reading, to: `/garage/${r.vehicleId}/history`, words: m(r.title, h.title, vName(r.vehicleId)) })))
        .filter((h) => h.words && h.vid),
    ].sort((a, b) => b.at.localeCompare(a.at))

    groups = [
      { name: tr('Vehicles'), hits: vehicles.filter((v) => m(v.nickname, v.reg, v.make, v.model, v.engineCode, v.engineNumber, v.frameNumber, v.year, v.notes, v.owner))
        .map((v) => ({ key: v.id, to: `/garage/${v.id}`, title: v.nickname, sub: [v.make, v.model, v.reg].filter(Boolean).join(' · ') })) },
      { name: tr('Projects'), hits: open.filter((j) => m(j.title, j.notes, vName(j.vehicleId), ...j.steps.map((x) => x.text)))
        .map((j) => ({ key: j.id, to: `/jobs/${j.id}`, title: j.title, sub: vName(j.vehicleId) })) },
      { name: tr('In projects'), hits: data.jobs.flatMap((job) => {
        // Words written on a step or a picture: opens the project at that step.
        const stepOf = new Map(job.steps.map((x) => [x.id, x.text]))
        const hit = (key: string, title: string, sub: string, stepId?: string) => ({ key, to: `/jobs/${job.id}?step=${stepId && stepOf.has(stepId) ? stepId : 'none'}`, title, sub })
        const inJob = { x: job.title }
        const log = job.log ?? []
        return [
          ...job.steps.filter((x) => m(x.text, x.notes)).map((x) => hit(x.id, m(x.text) ? x.text : x.notes!, tr('Step in {x}', inJob), x.id)),
          ...data.photos.filter((p) => p.jobId === job.id && m(p.caption, p.name)).map((p) => hit(p.id, p.name || p.caption!, p.sketch ? tr('Sketch in {x}', inJob) : tr('Photo in {x}', inJob), log.find((e) => e.photoId === p.id)?.stepId)),
          ...log.filter((e) => !e.photoId && m(e.text, e.url)).map((e) => hit(e.id, e.text || e.url!, e.url ? tr('Link in {x}', inJob) : tr('Note in {x}', inJob), e.stepId)),
        ]
      }) },
      { name: tr('My stuff'), hits: owned.map((t) => ({ key: t.id, to: `/stuff?item=${t.id}`, title: t.name, sub: t.lentTo ? tr('{name} has it', { name: t.lentTo.name }) : t.where,
        value: kindOf(t) !== 'material' ? undefined : t.low ? tr('Low') : t.amount != null && t.trackAmount !== false ? amountText(t.amount, t.unit) : t.ownedDetail })) },
      { name: tr('Parts'), hits: listed.map((t) => ({ key: t.id, to: `/stuff?item=${t.id}`, title: t.name, sub: [t.partNumber, ...(t.fits ?? []).map((f) => vName(f.vehicleId))].filter(Boolean).join(', '), value: tr('Not owned') })) },
      { name: tr('To buy'), hits: lines.map((l) => ({ key: l.key, title: l.name,
        to: l.item ? `/stuff?item=${l.item.id}${l.job ? `&job=${l.job.id}` : ''}` : `/stuff?job=${l.job!.id}&part=${l.partId}`,
        sub: [vName(l.job?.vehicleId), l.job?.title].filter(Boolean).join(', '), value: l.price != null ? gbp(l.price * l.qty) : undefined })) },
      { name: tr("Don't forget"), hits: data.flags.filter((f) => f.vehicleId && vehicles.some((v) => v.id === f.vehicleId) && m(f.text, vName(f.vehicleId))).sort((a, b) => Number(!!a.sortedAt) - Number(!!b.sortedAt))
        .map((f) => ({ key: f.id, to: `/garage/${f.vehicleId}/forget/${f.id}`, title: flagTitle(f), sub: vName(f.vehicleId), value: f.sortedAt ? tr('fixed {date}', { date: shortDayFmt(dayOf(f.sortedAt)) }) : flagWhen[f.when] })) },
      { name: tr('Car history'), hits: history.map((h) => ({ key: h.key, to: h.to, title: h.title, sub: [vName(h.vid), shortDayFmt(h.at)].filter(Boolean).join(', '), value: h.reading != null ? tr('at {x}', { x: num(h.reading) }) : undefined })) },
      { name: tr('Coming up'), hits: data.due.filter(({ r }) => !r.off && !answers.some((a) => a.key === r.id) && r.kind !== 'mileage' && m(r.title, r.notes, vName(r.vehicleId)))
        .map(({ r, v, due }) => ({ key: r.id, onClick: () => openReminder(r.id), title: r.title, sub: v?.nickname, value: dueText(due, v?.unit, false, r.snoozedUntil).text })) },
      { name: tr('All specs'), hits: data.vehicles.flatMap((v) => sheetRows(v, data.specs)).filter((x) => !(x.card && answers.length) && m(x.item, x.value, x.group, trv(x.group), x.source, vName(x.vehicleId)))
        .map((x) => ({ key: x.id, to: `/garage/${x.vehicleId}/specs`, title: x.item, sub: [vName(x.vehicleId), x.confirmed ? '' : tr('Not checked')].filter(Boolean).join(', '), value: x.value })) },
    ].filter((g) => g.hits.length)
  }
  const nothing = query.words.length > 0 && !answers.length && !groups.length

  return (
    <>
      <div className="flex items-center gap-3 px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-2">
        <h1 className="sr-only">{tr('Search')}</h1>
        <label className="box flex items-center gap-2 !py-0 flex-1 min-w-0 focus-within:!border-primary">
          <Icon name="search" size={20} className="text-muted shrink-0" />
          <input type="search" autoFocus aria-label={tr('Search everything')} placeholder={tr('Search everything')} value={q} onChange={(e) => type(e.target.value)} className="flex-1 min-w-0 bg-transparent !outline-none min-h-11 [&::-webkit-search-cancel-button]:hidden" />
          {q && <button type="button" aria-label={tr('Clear')} className="w-11 h-11 -me-3 shrink-0 flex items-center justify-center text-muted" onClick={() => type('')}><Icon name="close" size={20} /></button>}
        </label>
        <button type="button" className="link-btn shrink-0" onClick={() => { sessionStorage.removeItem('garage.search'); back() }}>{tr('Cancel')}</button>
      </div>
      <NoteBody>
        {!query.words.length && <p className="text-muted py-2">{tr('Try "oil", "tyre pressure", or the name of anything you own.')}</p>}
        {nothing && <p role="status" className="text-muted py-2">{tr('Nothing found. Try fewer words.')}</p>}
        {answers.length > 0 && (
          <section aria-label={tr('Answers')} className="rounded-xl bg-base-200 px-3.5 py-1">
            {answers.map((a) => {
              const body = (
                <>
                  <span className="block text-sm text-muted">{a.vehicle.nickname}, {a.label.toLocaleLowerCase()}</span>
                  <span className="block font-display font-bold text-xl leading-snug break-words">{a.value}</span>
                  {a.unsure && <span className="block text-[13px] text-warning">{tr('Not checked')}</span>}
                </>
              )
              return <Tap key={a.key} to={a.to} onClick={a.onClick} className="block w-full text-start min-h-11 py-2">{body}</Tap>
            })}
          </section>
        )}
        {groups.map((g) => (
          <section key={g.name} aria-label={g.name}>
            <NoteHeading>{g.name}</NoteHeading>
            <ul>{g.hits.slice(0, MAX).map((h) => <li key={h.key}><NoteRow bold title={h.title} sub={h.sub} value={h.value} to={h.to} onClick={h.onClick} end="chevron" /></li>)}</ul>
            {g.hits.length > MAX && <p className="text-sm text-muted py-1">{g.hits.length - MAX} {tr('more. Add a word to narrow it down.')}</p>}
          </section>
        ))}
      </NoteBody>
    </>
  )
}
