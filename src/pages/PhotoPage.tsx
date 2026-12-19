import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { TopBar, Field, ConfirmDialog } from '../components/ui'
import { PhotoMarks } from '../components/PhotoMarks'
import { PhotoAnnotator } from '../components/PhotoAnnotator'
import { usePhotoUrl } from '../lib/usePhoto'
import { locale } from '../i18n'
import { tr } from '../i18n'

/** One job photo: view it, draw on it, caption it (the caption is what screen readers say). */
export function PhotoPage() {
  const { id = '', photoId = '' } = useParams()
  const navigate = useNavigate()
  const photo = useLiveQuery(() => db.photos.get(photoId), [photoId])
  const url = usePhotoUrl(photoId)
  const [params] = useSearchParams()
  const [drawing, setDrawing] = useState(params.get('draw') === '1')
  const [caption, setCaption] = useState<string>()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const back = `/jobs/${id}`

  if (photo === undefined || !url) return <TopBar title={tr('Photo')} back={back} />
  if (photo === null) return <TopBar title={tr('Photo not found')} back={back} />
  const w = photo.width ?? 1280, h = photo.height ?? 960
  const cap = caption ?? photo.caption ?? ''

  if (drawing) return (
    <>
      <TopBar title={photo.sketch ? tr('Sketch') : tr('Draw on photo')} back={back} />
      <PhotoAnnotator url={url} width={w} height={h} initial={photo.marks ?? []}
        onCancel={() => (params.get('draw') === '1' ? navigate(back) : setDrawing(false))}
        onSave={async (marks) => { await db.photos.update(photo.id, { marks }); if (params.get('draw') === '1') navigate(back); else setDrawing(false) }} />
    </>
  )

  return (
    <>
      <TopBar title={photo.sketch ? tr('Sketch') : tr('Photo')} back={back} />
      <figure className="mx-4 mb-4">
        <div className="relative rounded-box overflow-hidden" style={{ aspectRatio: `${w} / ${h}` }}>
          <img src={url} alt={cap || tr("Job photo")} className="absolute inset-0 w-full h-full" />
          <PhotoMarks marks={photo.marks ?? []} width={w} height={h} />
        </div>
        <figcaption className="mt-2 text-sm opacity-80">{tr('Taken')}{' '}{new Date(photo.createdAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}{photo.marks?.length ? ` · ${photo.marks.length} marks` : ''}</figcaption>
      </figure>
      <form className="px-4" onSubmit={async (e) => { e.preventDefault(); await db.photos.update(photo.id, { caption: cap.trim() || undefined }); navigate(back) }}>
        <Field label={tr('Caption')} hint={tr('What the photo shows. Screen readers read this out.')}>
          <input className="input w-full" value={cap} onChange={(e) => setCaption(e.target.value)} placeholder={tr('e.g. Cracked manifold, front left stud')} />
        </Field>
        <div className="flex flex-wrap gap-2 mb-6">
          <button type="submit" className="btn btn-primary">{tr('Save')}</button>
          <button type="button" className="btn btn-secondary" onClick={() => setDrawing(true)}>{tr('Draw on photo')}</button>
          {!!photo.marks?.length && <button type="button" className="btn btn-outline" onClick={() => setConfirmClear(true)}>{tr('Clear drawing')}</button>}
          <button type="button" className="btn btn-ghost text-error" onClick={() => setConfirmDelete(true)}>{tr('Delete')}</button>
        </div>
      </form>
      <ConfirmDialog open={confirmClear} title={tr('Clear the drawing?')} text={tr('All arrows, circles and labels on this photo will be removed. The photo stays.')}
        confirm="Clear" onConfirm={async () => { await db.photos.update(photo.id, { marks: [] }); setConfirmClear(false) }} onCancel={() => setConfirmClear(false)} />
      <ConfirmDialog open={confirmDelete} title={tr('Delete this photo?')} text={tr('The photo and its drawing will be removed. This can\'t be undone.')}
        confirm="Delete" onConfirm={async () => { await db.photos.delete(photo.id); navigate(back) }} onCancel={() => setConfirmDelete(false)} />
    </>
  )
}
