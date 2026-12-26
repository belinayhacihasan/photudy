// "legacy" derleme: eski WebKitGTK sürümlerinde de çalışır.
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
// Sıra önemli: bu modül, üstteki pdf.mjs'in kurduğu global `pdfjsLib`'i okur. (Seçim düzeltmeleri + TextLayer.)
export { TextLayerBuilder } from "pdfjs-dist/legacy/web/pdf_viewer.mjs";

GlobalWorkerOptions.workerSrc = workerUrl;

const asset = (dir: string) => new URL(`/pdfjs/${dir}/`, location.href).href;

/** DİKKAT: `data` worker'a aktarılır, sonrasında kullanılamaz. */
export const openPdf = (data: Uint8Array) =>
  getDocument({
    data,
    cMapUrl: asset("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: asset("standard_fonts"),
    wasmUrl: asset("wasm"),
    iccUrl: asset("iccs"),
  });
