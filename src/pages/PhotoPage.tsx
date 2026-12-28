import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { useLeaveGuard } from '../components/Discard'
import { Icon } from '../components/Icon'
import { showToast, Sheet } from '../components/inplace'
import { NoteRow } from '../components/note'
import { db, now, type Photo } from '../db'
import { ConfirmDialog } from '../components/ui'
import { DrawEditor, type Draft } from '../components/DrawEditor'
import { defaultGrid } from '../lib/marks'
import { keepPhoto, keepPictureOf } from '../lib/bin'
import { landing, useReturn } from '../lib/backStack'
import { photoIdsOf, photoPatch } from '../lib/photoIds'
import { dropEmptySketches, movePhoto } from '../lib/jobLog'
import { tr } from '../i18n'

/** Who has this photo besides a project: an item or an issue. */
async function holderOf(photoId: string): Promise<{ table: 'tools' | 'flags'; id: string; ids: string[] } | undefined> {
  const has = (x: { photoId?: string; photoIds?: string[] }) => photoIdsOf(x).includes(photoId)
  const t = await db.tools.filter(has).first()
  if (t) return { table: 'tools', id: t.id, ids: photoIdsOf(t) }
  const f = await db.flags.filter(has).first()
  return f && { table: 'flags', id: f.id, ids: photoIdsOf(f) }
}

/**
 * /jobs/<project>/photos/<photo>, with - for the project when it is a photo of an item or an issue. A job photo or sketch opens straight in the editor. ?more=id,id = the other photos picked
 * at the same time (one editor, a strip to switch). ?from= = where to go back to. Save with no marks = a plain photo.
 */
export function PhotoPage() {
  const { id = '', photoId = '' } = useParams()
  const [params] = useSearchParams()
  const goTo = useReturn()
  const ids = [photoId, ...(params.get('more')?.split(',').filter(Boolean) ?? [])]
  const back = params.get('from') || (id === '-' ? '/' : `/jobs/${id}`)
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [index, setIndex] = useState(0)
  const [dropping, setDropping] = useState<Photo | null>(null)
  const [moving, setMoving] = useState<Photo | null>(null)
  // Phone Back or the ✕ with something drawn or typed asks first.
  const guard = useLeaveGuard()
  const job = useLiveQuery(() => db.jobs.get(id), [id])

  useEffect(() => {
    void db.photos.bulkGet(ids).then((list) => {
      const found = list.filter((p): p is Photo => !!p)
      setPhotos(found)
      setDrafts(Object.fromEntries(found.map((p) => [p.id, { marks: p.marks ?? [], caption: p.caption ?? '', name: p.name ?? '', grid: p.sketch && p.grid ? p.grid : undefined }])))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join()])

  // However you leave (Save, ✕ or phone Back), a sketch with nothing on it isn't kept.
  const opened = useRef<string[]>([])
  useEffect(() => { if (photos) opened.current = photos.map((p) => p.id) }, [photos])
  useEffect(() => () => { if (opened.current.length) void dropEmptySketches(id, opened.current) }, [id])

  const none = photos?.length === 0
  useEffect(() => { if (none && !opened.current.length) goTo(back) }, [none]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!photos?.length) return null

  async function save() {
    await db.transaction('rw', db.photos, async () => {
      for (const p of photos!) {
        const d = drafts[p.id]
        await db.photos.update(p.id, { marks: d.marks, caption: d.caption.trim() || undefined, ...(p.sketch ? { name: d.name.trim() || undefined, grid: d.grid } : {}) })
      }
    })
    const j = await db.jobs.get(id)
    if (j) await db.jobs.update(id, { updatedAt: now() })
    guard.release()
    // Back on the Steps tab, the step it belongs to is shown.
    if (/[?&]tab=steps/.test(back)) landing.step = j?.log?.find((e) => e.photoId === photos![index].id)?.stepId
    goTo(back)
  }
  async function remove(p: Photo) {
    setDropping(null)
    const title = p.name || p.caption || (p.sketch ? tr('Sketch') : tr('Picture'))
    const was = (await db.photos.get(p.id)) ?? p, j = await db.jobs.get(id), holder = j ? undefined : await holderOf(p.id)
    if (holder) await keepPictureOf(holder.table, holder.id, p.id, title)
    else await keepPhoto(j, p.id, title)
    await db.transaction('rw', db.photos, db.jobs, db.tools, db.flags, async () => {
      await db.photos.delete(p.id)
      if (j) await db.jobs.update(id, { log: (j.log ?? []).filter((e) => e.photoId !== p.id), coverPhotoId: j.coverPhotoId === p.id ? undefined : j.coverPhotoId, updatedAt: now() })
      if (holder) await db.table(holder.table).update(holder.id, { ...photoPatch(holder.ids.filter((x) => x !== p.id)), updatedAt: now() })
    })
    showToast(tr('Deleted'), async () => {
      await db.photos.put(was)
      if (j) await db.jobs.update(id, { log: j.log, coverPhotoId: j.coverPhotoId })
      if (holder) await db.table(holder.table).update(holder.id, photoPatch(holder.ids))
    })
    const rest = photos!.filter((x) => x.id !== p.id)
    if (!rest.length) { guard.release(); goTo(back); return }
    setPhotos(rest); setIndex(Math.min(index, rest.length - 1))
  }

  async function move(stepId?: string) {
    const pid = moving!.id
    setMoving(null)
    showToast(tr('Moved'), await movePhoto(id, pid, stepId))
  }
  const under = job?.log?.find((e) => e.photoId === moving?.id)?.stepId
  const places = job ? [...job.steps.map((s) => ({ id: s.id as string | undefined, text: s.text })), { id: undefined, text: tr('Not on a step') }] : []

  return (
    <>
      <DrawEditor photos={photos} drafts={drafts} index={index} setIndex={setIndex}
        setDraft={(pid, d) => { guard.touch(); setDrafts((all) => ({ ...all, [pid]: d })) }}
        onClose={() => goTo(back)} onSave={() => void save()} onDelete={setDropping} onMove={job?.steps.length ? setMoving : undefined} />
      <Sheet open={!!moving} title={tr('Move to step')} onClose={() => setMoving(null)}>
        <ul>{places.map((x) => <li key={x.id ?? ''}><NoteRow title={x.text} value={(under ?? '') === (x.id ?? '') ? <Icon name="check" size={20} /> : undefined} onClick={() => void move(x.id)} /></li>)}</ul>
      </Sheet>
      <ConfirmDialog open={!!dropping} title={dropping?.sketch ? tr('Delete this sketch?') : tr('Delete this photo?')} text={tr('It is kept for 30 days in Settings, Recently deleted.')}
        confirm="Delete" onConfirm={() => void remove(dropping!)} onCancel={() => setDropping(null)} />
    </>
  )
}

/** New sketch defaults: the remembered grid. */
export const newSketchGrid = defaultGrid
