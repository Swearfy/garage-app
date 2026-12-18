/** Shrink a picked photo to at most 1280 px wide JPEG so the device doesn't fill up. */
export async function shrinkImage(file: File, max = 1280): Promise<Blob> {
  return (await shrinkImageSized(file, max)).blob
}

export async function shrinkImageSized(file: File, max = 1280): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read photo'))), 'image/jpeg', 0.82))
  return { blob, width: c.width, height: c.height }
}
