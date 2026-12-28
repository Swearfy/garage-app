import type { PDFDocumentProxy } from 'pdfjs-dist'

/**
 * pdf.js, loaded only when a manual opens. Its worker is made from the app's own code (a blob), so it also runs in the preview,
 * and the decoders for scanned pages come along as data: nothing is fetched from anywhere.
 */
export async function openPdf(blob: Blob) {
  const [pdf, { default: Worker }, jbig2, jpeg2000] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline'),
    import('pdfjs-dist/wasm/jbig2.wasm?url&inline'), import('pdfjs-dist/wasm/openjpeg.wasm?url&inline'),
  ])
  const decoders: Record<string, string> = { 'jbig2.wasm': jbig2.default, 'openjpeg.wasm': jpeg2000.default }
  class Decoders {
    async fetch({ filename }: { filename: string }) {
      const url = decoders[filename]
      if (!url) throw new Error(`No ${filename}`)
      return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0))
    }
  }
  const worker = new Worker(), own = new pdf.PDFWorker({ port: worker as unknown as null })
  const task = pdf.getDocument({ data: await blob.arrayBuffer(), worker: own, BinaryDataFactory: Decoders, useWorkerFetch: false, useSystemFonts: true, isEvalSupported: false } as Parameters<typeof pdf.getDocument>[0])
  const close = () => { void task.destroy().finally(() => { own.destroy(); worker.terminate() }) }
  try { return { doc: await task.promise as PDFDocumentProxy, TextLayer: pdf.TextLayer, close } } catch (e) { close(); throw e }
}
export type OpenPdf = Awaited<ReturnType<typeof openPdf>>
