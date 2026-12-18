import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'

/** Object URL for a stored photo, released when no longer used. */
export function usePhotoUrl(photoId?: string) {
  const photo = useLiveQuery(() => (photoId ? db.photos.get(photoId) : undefined), [photoId])
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!photo) { setUrl(undefined); return }
    const u = URL.createObjectURL(photo.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [photo])
  return url
}
