/** Items and issues can have several photos. The first one is also `photoId`, so lists and older backups keep working. */
interface HasPhotos { photoId?: string; photoIds?: string[] }

/** Every photo, the main one first. `photoId` decides: an older version of the app only knows that one. */
export const photoIdsOf = (x: HasPhotos | undefined): string[] =>
  !x?.photoId ? [] : x.photoIds?.includes(x.photoId) ? [x.photoId, ...x.photoIds.filter((id) => id !== x.photoId)] : [x.photoId]

/** What to save for this list of photos. */
export const photoPatch = (ids: string[]): { photoId: string | undefined; photoIds: string[] | undefined } => ({ photoId: ids[0], photoIds: ids.length > 1 ? ids : undefined })
