import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId, now } from '../db'
import { EditBar, useEditMode } from '../components/EditBar'
import { Icon } from '../components/Icon'
import { Sheet, dismissToast, showToast } from '../components/inplace'
import { MenuButton } from '../components/MenuButton'
import { AddButton, FormField, NoteBody, NoteRow, PageHead, SaveButton, PickField } from '../components/note'
import { GrowBox } from '../components/GrowBox'
import { SpecEditor, type DraftSection } from '../components/SpecEditor'
import { useRemembered } from '../components/ui'
import { cardGroup, cardKeyByName, cardKeyOf, saveFigure, saveSheet, sheetRows, type DraftRow, type Fields, type SheetRow } from '../lib/cardFigures'
import { getGroupOrder, groupsInOrder, hasSeedFor, seedSheet, sourceOf, specGroups, type Manual } from '../lib/specSheet'
import { num, tr, trv } from '../i18n'

/**
 * Specifications (X1 to X3): every figure of one vehicle in a card per section, folded or open as you left it. The text can be selected
 * and copied. One without a value says "Look this up". Edit turns the same cards into boxes (SpecEditor); manuals are the last card.
 */
const label = (g: string) => (g === 'Torque' ? tr('Tightness') : trv(g))
/** A typed name that means an existing section is that section. */
const groupNamed = (text: string, groups: readonly string[]) => groups.find((g) => label(g).toLowerCase() === text.trim().toLowerCase()) ?? text.trim()
const NEW = '\u0000new'
/** Too long for half the width. */
const isLong = (r: { value: string }) => r.value.length > 24
const fieldsOf = (r: SheetRow): Fields => ({ group: r.group, item: r.item, value: r.value, source: r.source, url: r.url, manualId: r.manualId, page: r.page, confirmed: r.confirmed })

export function SpecSheetPage() {
  const { id = '' } = useParams(), nav = useNavigate(), [params] = useSearchParams()
  const data = useLiveQuery(async () => {
    const [v, rows, manuals, order] = await Promise.all([db.vehicles.get(id), db.specRows.where('vehicleId').equals(id).sortBy('order'), db.manuals.where('vehicleId').equals(id).sortBy('createdAt'), getGroupOrder(id)])
    return { v, rows, manuals, order }
  }, [id])
  const [q, setQ] = useState(params.get('q') ?? ''), [onlyEmpty, setOnlyEmpty] = useState(false)
  const [form, setForm] = useState<{ row?: SheetRow; draft?: DraftRow } | null>(null)
  const [folded, setFolded] = useRemembered<string>(`specs.folded.${id}`, '[]')
  const edit = useEditMode()
  const [draft, setDraft] = useState<DraftSection[]>([]), [gone, setGone] = useState<string[]>([]), [naming, setNaming] = useState<DraftSection | 'new' | null>(null)
  const file = useRef<HTMLInputElement>(null)
  if (!data) return null
  const { v, manuals, order } = data
  if (!v) return <PageHead title={tr('Vehicle not found')} back="/" />

  const rows = sheetRows(v, data.rows), names = groupsInOrder(rows, order), empty = rows.filter((r) => !r.value).length, only = onlyEmpty && empty > 0
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hit = (...text: (string | undefined)[]) => { const hay = text.join(' ').toLowerCase(); return words.every((w) => hay.includes(w)) }
  const groups = names.map((g) => ({ g, items: rows.filter((r) => r.group === g && (!only || !r.value) && hit(r.item, r.value, r.source, r.group, label(r.group))) })).filter((x) => x.items.length)
  const shut = new Set<string>(JSON.parse(folded) as string[])
  const fold = (g: string) => { if (shut.has(g)) shut.delete(g); else shut.add(g); setFolded(JSON.stringify([...shut])) }
  // While something is searched for, every card with a hit is open.
  const isShut = (g: string) => !words.length && !only && shut.has(g)

  function startEdit() {
    dismissToast()   // its Undo would change what is being edited
    setDraft(names.map((name) => ({ id: newId(), name, rows: rows.filter((r) => r.group === name).map((r) => ({ key: r.id, row: r, fields: fieldsOf(r) })) })))
    setGone([]); setQ(''); setOnlyEmpty(false); edit.start()
  }
  const change = (s: DraftSection[]) => { edit.touch(); setDraft(s) }
  async function saveAll(e: FormEvent) {
    e.preventDefault()
    const undo = await saveSheet(id, draft.filter((s) => s.rows.length).map((s) => ({ ...s, rows: s.rows.map((d) => ({ ...d, fields: { ...d.fields, value: d.fields.value.trim(), confirmed: !!d.fields.value.trim() && d.fields.confirmed } })) })), gone)
    edit.done(); showToast(tr('Saved'), undo)
  }
  /** While editing it goes into the draft; otherwise it is saved at once. */
  async function keep(f: Fields) {
    const was = form
    setForm(null)
    if (edit.on) {
      const d: DraftRow = was?.draft ? { ...was.draft, fields: f } : { key: newId(), fields: f }
      const rest = draft.map((s) => ({ ...s, rows: s.name === f.group && s.rows.some((r) => r.key === d.key) ? s.rows.map((r) => (r.key === d.key ? d : r)) : s.rows.filter((r) => r.key !== d.key) }))
      const home = rest.find((s) => s.name === f.group)
      change(!home ? [...rest, { id: newId(), name: f.group, rows: [d] }] : home.rows.some((r) => r.key === d.key) ? rest : rest.map((s) => (s === home ? { ...s, rows: [...s.rows, d] } : s)))
      return
    }
    showToast(tr('Saved'), await saveFigure(id, f, was?.row, was?.row?.order ?? rows.reduce((n, r) => Math.max(n, r.order + 1), 0)))
  }
  function rename(text: string) {
    const at = naming, name = groupNamed(text, [...draft.map((s) => s.name), ...specGroups])
    setNaming(null)
    if (!name || !at) return
    const twin = draft.find((s) => s.name === name && s !== at)
    if (at === 'new') { if (!twin) change([...draft, { id: newId(), name, rows: [] }]); return }
    // The same name as another section puts them together.
    change(twin ? draft.filter((s) => s !== at).map((s) => (s === twin ? { ...s, rows: [...s.rows, ...at.rows] } : s)) : draft.map((s) => (s === at ? { ...s, name } : s)))
  }
  async function addManual(f?: File) {
    if (!f) return
    const m: Manual = { id: newId(), vehicleId: id, name: f.name.replace(/\.pdf$/i, ''), blob: f, size: f.size, createdAt: now() }
    await db.manuals.add(m)
    showToast(tr('Manual added'), () => db.manuals.delete(m.id))
  }
  const read = (m: Manual, page?: number, row?: SheetRow) => nav(`/garage/${id}/manual/${m.id}?page=${page ?? 1}${row ? `&for=${row.id}` : ''}`)
  const mb = (m: Manual) => (m.size < 104858 ? `${Math.max(1, Math.round(m.size / 1024))} KB` : `${num(Math.round(m.size / 104857.6) / 10)} MB`)

  return (
    <>
      <style>{'@media print { nav, .skip-link, .no-print { display: none !important } main { padding-bottom: 0 !important } .spec-shut { display: grid !important } }'}</style>
      <PageHead back={`/garage/${id}?tab=details`} title={tr('All specs')} sub={v.nickname} action={!edit.on && rows.length > 0 && <button type="button" className="no-print add-btn" onClick={startEdit}><Icon name="edit" size={18} />{tr('Edit')}</button>} />
      <NoteBody>
        {edit.on ? <form id="specs" onSubmit={(e) => void saveAll(e)}>
          <SpecEditor sections={draft} onChange={change} label={label} closed={(g) => shut.has(g)} onFold={fold} onRename={setNaming} onDetails={(d) => setForm({ draft: d })} />
          <div className="flex flex-wrap gap-x-6 mt-2"><AddButton onClick={() => setForm({})}>{tr('Specification')}</AddButton><AddButton onClick={() => setNaming('new')}>{tr('Section')}</AddButton></div>
          {manuals.some((m) => !gone.includes(m.id)) && <section className="rounded-xl bg-base-200 px-3.5 pb-1 mt-2"><h2 className="spec-h min-h-13 flex items-center">{tr('Manuals')}</h2>
            {manuals.filter((m) => !gone.includes(m.id)).map((m) => <div key={m.id} className="flex items-center gap-2 min-h-12 border-t border-neutral"><span className="flex-1 min-w-0 break-words py-2">{m.name}</span>
              <button type="button" className="w-11 h-11 -me-3 shrink-0 flex items-center justify-center text-muted" aria-label={tr('Delete {x}', { x: m.name })} onClick={() => { edit.touch(); setGone([...gone, m.id]) }}><Icon name="close" size={17} /></button></div>)}</section>}
        </form> : <>
          {rows.length + words.length > 0 && <label className="no-print box flex items-center gap-2.5 !py-0 !bg-transparent focus-within:outline-2 focus-within:outline-primary"><Icon name="search" size={20} className="text-muted" />
            <input type="search" aria-label={tr('Search')} placeholder={tr('Search, like drain plug')} className="flex-1 min-w-0 h-[46px] bg-transparent outline-none text-base placeholder:text-muted placeholder:opacity-100" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
          {empty > 0 && <button type="button" aria-pressed={only} className="no-print min-h-11 flex items-center gap-2 text-[15px] font-semibold text-warning" onClick={() => setOnlyEmpty(!only)}><Icon name="warn" size={17} />{tr('{n} to look up', { n: empty })}{only && <span className="text-primary ms-2">{tr('Show all')}</span>}</button>}
          {!empty && <div className="h-2.5" />}

          {rows.length === 0 && !words.length && <>
            <p className="text-muted pb-2">{tr('No specifications yet')}</p>
            {hasSeedFor(v.reg) && <button type="button" className="link-btn" onClick={() => seedSheet(id)}>{tr('Fill from my notes')}</button>}
          </>}
          {words.length > 0 && groups.length === 0 && <p className="text-muted pb-2">{tr('Nothing found.')}</p>}

          <div className="flex flex-col gap-2">
            {groups.map(({ g, items }) => (
              <section key={g} className="rounded-xl bg-base-200 px-3.5 break-inside-avoid">
                <h2><button type="button" aria-expanded={!isShut(g)} className="w-full min-h-13 flex items-center gap-1.5 -ms-1 text-start" onClick={() => fold(g)}><Icon name="expand" size={20} className={`text-muted ${isShut(g) ? '-rotate-90' : ''}`} /><span className="spec-h">{label(g)}</span><span className="text-sm text-muted tabular">{items.length}</span></button></h2>
                <dl className={`spec-grid pb-3.5 ${isShut(g) ? 'hidden spec-shut' : ''}`}>{items.map((r) => <Figure key={r.id} r={r} manuals={manuals} href={(m) => `/garage/${id}/manual/${m.id}?page=${r.page ?? 1}`} onRead={(m) => read(m, 1, r)} onType={() => setForm({ row: r })} />)}</dl>
              </section>
            ))}
            {!words.length && !only && manuals.length > 0 && <section className="no-print rounded-xl bg-base-200 px-3.5 pb-1"><h2 className="spec-h min-h-13 flex items-center">{tr('Manuals')}</h2>
              <div className="[&>*]:border-t [&>*]:border-neutral">{manuals.map((m) => <NoteRow key={m.id} line={false} title={m.name} value={mb(m)} end="chevron" onClick={() => read(m)} />)}</div></section>}
          </div>
          <div className="no-print flex flex-wrap items-center gap-x-6 mt-2"><AddButton onClick={() => setForm({})}>{tr('Specification')}</AddButton><AddButton onClick={() => file.current?.click()}>{tr('Manual')}</AddButton>
            {rows.length > 0 && <button type="button" className="add-btn !text-muted ms-auto" onClick={() => window.print()}><Icon name="print" size={19} />{tr('Print')}</button>}</div>
        </>}
      </NoteBody>
      <EditBar edit={edit} form="specs" />

      <input ref={file} type="file" accept="application/pdf,.pdf" className="hidden" aria-hidden tabIndex={-1} onChange={(e) => { void addManual(e.target.files?.[0]); e.target.value = '' }} />
      <Sheet open={!!form} title={form?.row || form?.draft ? tr('Edit specification') : tr('Add specification')} onClose={() => setForm(null)}>
        {form && <FigureForm key={form.draft?.key ?? form.row?.id ?? 'new'} fields={form.draft?.fields ?? (form.row && fieldsOf(form.row))} card={form.draft?.row?.card ?? form.row?.card} rows={rows} manuals={manuals} groups={[...new Set([...(edit.on ? draft.map((s) => s.name) : names), ...specGroups])]} onSave={(f) => void keep(f)} />}
      </Sheet>
      <Sheet open={!!naming} title={naming === 'new' ? tr('Add section') : tr('Rename section')} onClose={() => setNaming(null)}>
        {naming && <NameForm from={naming === 'new' ? '' : label(naming.name)} onSave={rename} />}
      </Sheet>
    </>
  )
}

function Figure({ r, manuals, href, onRead, onType }: { r: SheetRow; manuals: Manual[]; href: (m: Manual) => string; onRead: (m: Manual) => void; onType: () => void }) {
  const m = r.manualId ? manuals.find((x) => x.id === r.manualId) : undefined
  const from = 'inline-flex items-start gap-1.5 text-sm leading-snug'
  const lookUp = <span className="font-semibold text-warning">{tr('Look this up')}</span>
  return (
    <div className={`min-w-0 ${isLong(r) ? 'wide' : ''}`}>
      <dt className="text-sm leading-snug text-muted break-words">{r.item}</dt>
      <dd>
        {r.value ? <span className="block font-semibold leading-snug break-words">{r.value}</span>
          : manuals.length ? <MenuButton<string> label={`${tr('Look this up')}: ${r.item}`} className="min-h-11 -my-2.5 text-start" options={[...manuals.map((x) => ({ value: x.id, label: x.name, icon: 'book' as const })), { value: '', label: tr('Type the value'), icon: 'edit' as const }]} onPick={(x) => { const book = manuals.find((y) => y.id === x); if (book) onRead(book); else setTimeout(onType, 0) }}>{lookUp}</MenuButton>
            : <button type="button" className="min-h-11 -my-2.5 text-start" aria-label={`${tr('Look this up')}: ${r.item}`} onClick={onType}>{lookUp}</button>}
        {r.value && !r.confirmed && <span className="block text-sm text-warning">{tr('Unverified')}</span>}
        {m ? <Link to={href(m)} className={`${from} no-print min-h-11 -mb-2 py-1.5 text-primary`}><Icon name="book" size={16} className="shrink-0 mt-0.5" /><span className="min-w-0 break-words">{r.source ?? [m.name, r.page && tr('page {n}', { n: r.page })].filter(Boolean).join(', ')}</span></Link>
          : r.url && /^https?:\/\//i.test(r.url) ? <a href={r.url} target="_blank" rel="noreferrer" className={`${from} min-h-11 -mb-2 py-1.5 text-primary`}><Icon name="chainLink" size={16} className="shrink-0 mt-0.5" /><span className="min-w-0 break-words">{r.source || r.url}</span></a>
          : r.source && <span className="block text-sm leading-snug text-muted break-words">{r.source}</span>}
      </dd>
    </div>
  )
}

function NameForm({ from, onSave }: { from: string; onSave: (to: string) => void }) {
  const [text, setText] = useState(from)
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(text) }} className="flex flex-col gap-3">
      <FormField label={tr('Name')}><input autoFocus className="box" value={text} onChange={(e) => setText(e.target.value)} /></FormField>
      <SaveButton disabled={!text.trim()} />
    </form>
  )
}

/** Only the name is needed. Without a value it waits as "Look this up". */
function FigureForm({ fields, card, rows, manuals, groups, onSave }: { fields?: Fields; card?: string; rows: SheetRow[]; manuals: Manual[]; groups: string[]; onSave: (f: Fields) => void }) {
  const shown = fields?.source ?? fields?.url ?? ''
  const [item, setItem] = useState(fields?.item ?? ''), [value, setValue] = useState(fields?.value ?? ''), [from, setFrom] = useState(shown), [group, setGroup] = useState(fields?.group ?? ''), [other, setOther] = useState(''), [sure, setSure] = useState(!fields?.value || fields.confirmed)
  const fromBox = useRef<HTMLInputElement>(null)
  useEffect(() => { if (from.endsWith(' ')) fromBox.current?.setSelectionRange(from.length, from.length) }, [from])
  // The name says where it belongs, until you pick a section yourself.
  const named = !group ? cardKeyByName(item, value) : undefined
  const home = named ? cardGroup[named] : group === NEW ? groupNamed(other, groups) : group || groups[0]
  const cardKey = card ? undefined : cardKeyOf({ group: home, item, value })
  const already = cardKey && rows.find((r) => r.card === cardKey && r.value.trim() !== value.trim())
  const ok = !!item.trim() && !!home
  function save(e: FormEvent) {
    e.preventDefault()
    if (!ok) return
    const source = fields && from === shown ? { source: fields.source, url: fields.url, manualId: fields.manualId, page: fields.page } : sourceOf(from, manuals)
    onSave({ group: home, item: item.trim(), value: value.trim(), source: undefined, url: undefined, manualId: undefined, page: undefined, ...source, confirmed: !!value.trim() && (value.trim() !== fields?.value || sure) })
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <FormField label={tr('Name')}><GrowBox autoFocus={!fields} disabled={!!card} className="box disabled:text-muted" placeholder={tr('Drain plug')} value={item} onChange={(e) => setItem(e.target.value)} /></FormField>
        <FormField label={tr('Value')}><GrowBox autoFocus={!!fields && !fields.value} className="box" placeholder={tr('Look up later')} value={value} onChange={(e) => setValue(e.target.value)} /></FormField>
      </div>
      <PickField label={tr('Section')} value={group === NEW ? NEW : home} onPick={setGroup} options={[...groups.map((g) => ({ value: g, label: label(g) })), { value: NEW, label: tr('New section') }]} />
      {group === NEW && <FormField label={tr('Name of the section')}><input autoFocus className="box" value={other} onChange={(e) => setOther(e.target.value)} /></FormField>}
      <FormField label={tr('Where it is from (optional)')}><input ref={fromBox} className="box" placeholder={tr('Manual or web link')} value={from} onChange={(e) => setFrom(e.target.value)} /></FormField>
      {!from && manuals.length > 0 && <div className="flex flex-wrap gap-2 -mt-1">{manuals.map((m) => <button key={m.id} type="button" className="choice !flex-none !px-3.5 max-w-full break-words" onClick={() => { setFrom(`${m.name}, ${tr('page {n}', { n: '' }).trim()} `); fromBox.current?.focus() }}>{m.name}</button>)}</div>}
      {fields?.value && !fields.confirmed && value.trim() === fields.value && <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />{tr('I checked it')}</label>}
      {already && <p role="status" className="text-[15px] text-warning">{tr('Already saved: {x}. Saving replaces it and keeps the old one in Source.', { x: already.value })}</p>}
      {!value.trim() && <p className="flex items-start gap-2 text-[15px] leading-snug text-warning"><Icon name="warn" size={17} className="shrink-0 mt-0.5" />{tr('Saved without a value, it shows as Look this up.')}</p>}
      <SaveButton disabled={!ok} />
    </form>
  )
}
