import { useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { TopBar } from '../components/ui'
import { Icon } from '../components/Icon'
import { tr } from '../i18n'

type Hit = { key: string; to: string; title: string; sub?: string }
const MAX = 15

/** Every word must appear somewhere in the text, in any order, ignoring case. */
const matches = (words: string[], ...parts: (string | number | undefined)[]) => {
  const hay = parts.filter((x) => x != null).join(' ').toLowerCase()
  return words.every((w) => hay.includes(w))
}

/** One search box across vehicles, jobs (and their parts), tools and the torque and fluids sheets. */
export function SearchPage() {
  const [q, setQ] = useState('')
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const data = useLiveQuery(async () => ({
    vehicles: await db.vehicles.toArray(), jobs: await db.jobs.toArray(),
    tools: await db.tools.toArray(), specs: await db.specRows.toArray(),
  }), [])

  let groups: { name: string; hits: Hit[] }[] = []
  if (data && words.length) {
    const vName = (id?: string) => data.vehicles.find((v) => v.id === id)?.nickname
    groups = [
      { name: 'Vehicles', hits: data.vehicles.filter((v) => matches(words, v.nickname, v.reg, v.make, v.model, v.engineCode, v.year, v.notes))
        .map((v) => ({ key: v.id, to: `/garage/${v.id}`, title: v.nickname, sub: [v.make, v.model, v.reg].filter(Boolean).join(' · ') })) },
      { name: 'Jobs', hits: data.jobs.filter((j) => matches(words, j.title, j.notes, j.status, vName(j.vehicleId), ...j.steps.map((s) => s.text)))
        .map((j) => ({ key: j.id, to: `/jobs/${j.id}`, title: j.title, sub: [vName(j.vehicleId), j.status].filter(Boolean).join(' · ') })) },
      { name: 'Parts on jobs', hits: data.jobs.flatMap((j) => j.parts.filter((p) => matches(words, p.name))
        .map((p) => ({ key: `${j.id}-${p.id}`, to: `/jobs/${j.id}`, title: p.name, sub: `${j.title}${p.bought ? ' · bought' : ''}` }))) },
      { name: 'Tools', hits: data.tools.filter((t) => matches(words, t.name, t.notes, t.ownedDetail, t.deal?.name, t.upgrade?.name))
        .map((t) => ({ key: t.id, to: `/tools/${t.id}`, title: t.name, sub: t.state === 'owned' ? `You own this${t.ownedDetail ? `: ${t.ownedDetail}` : ''}` : `Wish list · ${t.wishStatus ?? ''}` })) },
      { name: 'Torque and fluids', hits: data.specs.filter((s) => matches(words, s.item, s.value, s.group, vName(s.vehicleId)))
        .map((s) => ({ key: s.id, to: `/garage/${s.vehicleId}/specs`, title: `${s.item}: ${s.value}${s.confirmed ? '' : ' (not confirmed)'}`, sub: vName(s.vehicleId) })) },
    ].filter((g) => g.hits.length)
  }
  const total = groups.reduce((n, g) => n + g.hits.length, 0)

  return (
    <>
      <TopBar title={tr('Search')} back="/" search={false} />
      <div className="px-4">
        <label className="input w-full mb-2">
          <Icon name="search" />
          <span className="sr-only">{tr('Search everything')}</span>
          <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('e.g. drain plug, Vito, torque wrench')} />
        </label>
        <p role="status" className="text-sm opacity-80 mb-2">
          {!words.length ? tr("Searches vehicles, jobs, parts, tools and torque and fluids sheets.") : total ? `${total} found` : tr("Nothing found. Try fewer words.")}
        </p>
      </div>
      {groups.map((g) => (
        <section key={g.name} aria-labelledby={`s-${g.name}`} className="mb-2">
          <h2 id={`s-${g.name}`} className="px-4 pt-2 font-bold">{g.name} <span className="font-normal opacity-80">({g.hits.length})</span></h2>
          <ul>
            {g.hits.slice(0, MAX).map((h) => (
              <li key={h.key}>
                <Link to={h.to} className="list-row-link">
                  <span className="flex-1"><span className="block">{h.title}</span>{h.sub && <span className="block text-sm opacity-80">{h.sub}</span>}</span>
                  <Icon name="chevron" />
                </Link>
              </li>
            ))}
          </ul>
          {g.hits.length > MAX && <p className="px-4 text-sm opacity-80">{g.hits.length - MAX}{' '}{tr('more. Add a word to narrow it down.')}</p>}
        </section>
      ))}
    </>
  )
}
