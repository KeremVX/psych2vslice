import JSZip from 'jszip';
import type { OutputFile } from '../types/project';
import { extname } from '../utils/paths';

export interface ExportOptions {
  /**
   * Top-level folder inside the archive ('' = none). With a folder, extracting the
   * zip into `mods/` yields `mods/<folder>/_polymod_meta.json`, which is what V-Slice expects.
   */
  folder?: string;
  /** `percent` goes from 0 to 100; `label` is the file (or phase) being worked on. */
  onProgress?: (percent: number, label: string) => void;
}

export interface BuiltArchive {
  zip: JSZip;
  /** Files that were written to the archive. */
  fileCount: number;
  /** Files whose producer returned nothing (e.g. Freeplay icons that could not be drawn). */
  skipped: string[];
}

/** Formats that are already compressed; deflating them again only burns CPU. */
const STORED = new Set(['.png', '.jpg', '.jpeg', '.webp', '.ogg', '.mp3', '.flac', '.mp4', '.zip']);

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Fills a JSZip with the converted files. Binary sources are read here, one at a time. */
export async function fillArchive(files: OutputFile[], options: ExportOptions = {}): Promise<BuiltArchive> {
  const zip = new JSZip();
  const root = options.folder ? (zip.folder(options.folder) as JSZip) : zip;
  const skipped: string[] = [];
  let done = 0;
  for (const file of files) {
    if (file.type === 'text') {
      root.file(file.path, file.content, { compression: 'DEFLATE' });
    } else {
      const data = typeof file.source === 'function' ? await file.source() : await file.source.bytes();
      if (data) {
        root.file(file.path, data, { binary: true, compression: STORED.has(extname(file.path)) ? 'STORE' : 'DEFLATE' });
      } else {
        skipped.push(file.path);
      }
    }
    done++;
    // Reading files is half of the work, writing the archive is the other half.
    options.onProgress?.((done / files.length) * 50, file.path);
    if (done % 20 === 0) await yieldToUi();
  }
  return { zip, fileCount: done - skipped.length, skipped };
}

/** Archive as bytes: used by tests and anything that is not a browser. */
export async function buildPolymodZip(
  files: OutputFile[],
  options: ExportOptions = {},
): Promise<{ bytes: Uint8Array; fileCount: number; skipped: string[] }> {
  const { zip, fileCount, skipped } = await fillArchive(files, options);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } }, (m) =>
    options.onProgress?.(50 + m.percent / 2, m.currentFile ?? 'compressing'),
  );
  return { bytes, fileCount, skipped };
}

type SaveAs = (data: Blob, fileName: string) => void;

/** Plain `<a download>` click; used when file-saver cannot be loaded. */
function anchorDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** file-saver is a UMD package, so the shape of the module namespace depends on the bundler; accept all of them. */
async function resolveSaveAs(): Promise<SaveAs> {
  try {
    const mod = (await import('file-saver')) as unknown as { saveAs?: SaveAs; default?: SaveAs & { saveAs?: SaveAs } };
    const fn = mod.saveAs ?? mod.default?.saveAs ?? mod.default;
    if (typeof fn === 'function') return fn;
  } catch {
    /* fall through to the anchor download */
  }
  return anchorDownload;
}

/** Builds the archive and hands it to the browser as a download. */
export async function downloadPolymodZip(
  files: OutputFile[],
  fileName: string,
  options: ExportOptions = {},
): Promise<{ fileCount: number; skipped: string[]; size: number }> {
  const { zip, fileCount, skipped } = await fillArchive(files, options);
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'DEFLATE', compressionOptions: { level: 6 } }, (m) =>
    options.onProgress?.(50 + m.percent / 2, m.currentFile ?? 'compressing'),
  );
  (await resolveSaveAs())(blob, fileName);
  options.onProgress?.(100, 'done');
  return { fileCount, skipped, size: blob.size };
}
