import JSZip from 'jszip';
import { extname, normalizePath, stripExt } from '../utils/paths';
import type { VFile } from './vfs';

/** What the user dropped, flattened into virtual files. */
export interface LoadedUpload {
  files: VFile[];
  /** Name of the dropped zip / folder. Used as the mod name when the mod root has no folder name. */
  name: string;
  /** Non-fatal remarks (unreadable archives, unsupported archive types, ...). */
  notes: string[];
}

/** Keeps a hostile or accidental huge archive from freezing the tab. */
export const MAX_ENTRIES = 60_000;

/** Files and folders that are never part of a mod. */
const JUNK =
  /(^|\/)(__MACOSX|\.git|\.svn|\.idea|\.vscode|node_modules)(\/|$)|(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;
export const isJunk = (path: string): boolean => JUNK.test(path);

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Wraps a browser `File`; the bytes are only read when somebody asks for them. */
export function fromBrowserFile(file: File, path: string): VFile {
  return {
    path: normalizePath(path),
    size: file.size,
    text: () => file.text(),
    bytes: async () => new Uint8Array(await file.arrayBuffer()),
  };
}

function entrySize(entry: JSZip.JSZipObject): number {
  // JSZip does not expose the uncompressed size publicly; fall back to 0 when the internals change.
  const data = (entry as unknown as { _data?: { uncompressedSize?: number } })._data;
  return typeof data?.uncompressedSize === 'number' ? data.uncompressedSize : 0;
}

/** Opens a zip archive. Entries are decompressed lazily, so a large mod does not fill the memory up front. */
export async function loadZipData(data: Blob | ArrayBuffer | Uint8Array, prefix = ''): Promise<VFile[]> {
  const zip = await JSZip.loadAsync(data);
  const out: VFile[] = [];
  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    const path = normalizePath(prefix ? `${prefix}/${relativePath}` : relativePath);
    if (!path || isJunk(path)) return;
    out.push({
      path,
      size: entrySize(entry),
      text: () => entry.async('string'),
      bytes: () => entry.async('uint8array'),
    });
  });
  if (out.length > MAX_ENTRIES) throw new Error(`the archive holds ${out.length} files (limit ${MAX_ENTRIES})`);
  return out;
}

interface Item {
  file: File;
  /** Path inside the upload, e.g. "MyMod/data/song/song.json" or just "song.json". */
  path: string;
}

async function assemble(items: Item[]): Promise<LoadedUpload> {
  const notes: string[] = [];
  const files: VFile[] = [];
  const archives = items.filter((i) => !i.path.includes('/') && extname(i.path) === '.zip');
  const loose = items.filter((i) => !archives.includes(i));
  let name = '';

  for (const { file, path } of archives) {
    try {
      // With several archives, keep them apart so that their files cannot overwrite each other.
      files.push(...(await loadZipData(file, archives.length > 1 ? stripExt(path) : '')));
      name ||= stripExt(path);
    } catch (err) {
      notes.push(`"${path}" could not be opened as a zip archive (${message(err)}).`);
    }
  }
  for (const { file, path } of loose) {
    if (isJunk(path)) continue;
    if (!path.includes('/') && /\.(rar|7z|tar|gz|tgz|bz2|xz)$/i.test(path)) {
      notes.push(`"${path}" is not a zip archive. Extract it first, or pack the mod as .zip.`);
      continue;
    }
    files.push(fromBrowserFile(file, path));
  }
  if (files.length > MAX_ENTRIES) throw new Error(`The upload holds ${files.length} files (limit ${MAX_ENTRIES}).`);

  if (!name && loose.length > 0) {
    const first = normalizePath(loose[0].path);
    name = first.includes('/') ? first.slice(0, first.indexOf('/')) : '';
  }
  return { files, name: name || 'psych-mod', notes };
}

/** Handles files from an `<input type="file">`, including `webkitdirectory` folder picks. */
export async function loadFileList(list: File[]): Promise<LoadedUpload> {
  return assemble(list.map((file) => ({ file, path: file.webkitRelativePath || file.name })));
}

/* ------------------------------------------------------------------ */
/* Drag & drop (files, zips and whole folders)                          */
/* ------------------------------------------------------------------ */

function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  // readEntries() returns the directory in batches (about 100 entries); keep asking until it is empty.
  return new Promise((resolve, reject) => {
    const all: FileSystemEntry[] = [];
    const next = () =>
      reader.readEntries((batch) => {
        if (batch.length === 0) resolve(all);
        else {
          all.push(...batch);
          next();
        }
      }, reject);
    next();
  });
}

const entryToFile = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject));

async function walk(entry: FileSystemEntry, out: Item[]): Promise<void> {
  if (isJunk(entry.fullPath)) return;
  if (entry.isFile) {
    out.push({ file: await entryToFile(entry as FileSystemFileEntry), path: entry.fullPath });
  } else if (entry.isDirectory) {
    const children = await readAllEntries((entry as FileSystemDirectoryEntry).createReader());
    await Promise.all(children.map((child) => walk(child, out)));
  }
  if (out.length > MAX_ENTRIES) throw new Error(`The dropped folder holds more than ${MAX_ENTRIES} files.`);
}

/**
 * Reads whatever was dropped on the page. A DataTransfer is only valid while the
 * event handler runs, so every entry is collected *before* the first await.
 */
export function loadDataTransfer(dt: DataTransfer): Promise<LoadedUpload> {
  const entries: FileSystemEntry[] = [];
  for (const item of Array.from(dt.items ?? [])) {
    if (item.kind !== 'file') continue;
    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
    if (entry) entries.push(entry);
  }
  const plain = Array.from(dt.files ?? []);
  if (entries.length === 0) return loadFileList(plain);

  return (async () => {
    const items: Item[] = [];
    await Promise.all(entries.map((entry) => walk(entry, items)));
    return assemble(items.map((i) => ({ ...i, path: normalizePath(i.path) })));
  })();
}
