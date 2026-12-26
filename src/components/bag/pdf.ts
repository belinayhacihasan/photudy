// "legacy" derleme: eski WebKitGTK sürümlerinde de çalışır.
import { getDocument, GlobalWorkerOptions, PDFDataRangeTransport } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
// Sıra önemli: bu modül, üstteki pdf.mjs'in kurduğu global `pdfjsLib`'i okur. (Seçim düzeltmeleri + TextLayer.)
export { TextLayerBuilder } from "pdfjs-dist/legacy/web/pdf_viewer.mjs";

GlobalWorkerOptions.workerSrc = workerUrl;

const asset = (dir: string) => new URL(`/pdfjs/${dir}/`, location.href).href;

const PART = 1 << 20;
const RUST_MAX = 8 * PART;

/**
 * Dosyanın yalnız gereken parçalarını `read(begin, end)` ile ister; büyük kitap belleğe bütün alınmaz.
 * pdf.js'in hata kanalı yok: okunamayan parça `onError`'a gider. `destroy()` bekleyenleri sessizce bırakır.
 */
export function openPdf(size: number, read: (begin: number, end: number) => Promise<Uint8Array>, onError: (e: unknown) => void) {
  const range = new PDFDataRangeTransport(size, null);
  let closed = false;
  range.requestDataRange = async (begin, end) => {
    try {
      // pdf.js bitişik parçaları birleştirip 8 MB'tan büyük aralık isteyebilir; tek parça halinde geri ister.
      const chunk = new Uint8Array(end - begin);
      for (let at = begin; at < end && !closed; at += RUST_MAX) chunk.set(await read(at, Math.min(end, at + RUST_MAX)), at - begin);
      if (!closed) range.onDataRange(begin, chunk);
    } catch (e) {
      if (!closed) onError(e);
    }
  };
  range.abort = () => {
    closed = true;
  };
  return getDocument({
    range,
    rangeChunkSize: PART,
    disableAutoFetch: true,
    disableStream: true,
    cMapUrl: asset("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: asset("standard_fonts"),
    wasmUrl: asset("wasm"),
    iccUrl: asset("iccs"),
  });
}
