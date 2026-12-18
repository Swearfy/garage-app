import { Link } from 'react-router'
import type { Photo } from '../db'
import { usePhotoUrl } from '../lib/usePhoto'
import { PhotoMarks } from './PhotoMarks'
import { tr } from '../i18n'

export function PhotoThumb({ p, jobId }: { p: Photo; jobId: string }) {
  const url = usePhotoUrl(p.id)
  const w = p.width ?? 1280, h = p.height ?? 960
  return (
    <Link to={`/jobs/${jobId}/photos/${p.id}`} className="block">
      <span className="relative block rounded-box overflow-hidden bg-base-300" style={{ aspectRatio: `${w} / ${h}` }}>
        {url && <img src={url} alt={p.caption || tr("Job photo")} className="absolute inset-0 w-full h-full" />}
        <PhotoMarks marks={p.marks ?? []} width={w} height={h} />
      </span>
      {p.caption && <span className="block text-sm mt-1 line-clamp-2">{p.caption}</span>}
    </Link>
  )
}
