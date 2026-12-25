import { normalizePath } from '../utils/paths';

/** A file inside the (in-memory) virtual file system. Contents are read lazily. */
export interface VFile {
  /** Normalised path (forward slashes) relative to the detected mod root. */
  path: string;
  size: number;
  text(): Promise<string>;
  bytes(): Promise<Uint8Array>;
}

/**
 * Minimal case-insensitive virtual file system.
 *
 * Psych Engine mods are authored on Windows / macOS (case-insensitive) but
 * V-Slice runs on case-sensitive platforms too, so lookups here ignore case
 * while every stored path keeps its original spelling.
 */
export class VirtualFs {
  private readonly byPath = new Map<string, VFile>();
  private readonly byLower = new Map<string, VFile>();

  constructor(files: Iterable<VFile> = []) {
    for (const f of files) this.add(f);
  }

  add(file: VFile): void {
    const path = normalizePath(file.path);
    const entry: VFile = path === file.path ? file : { ...file, path };
    this.byPath.set(path, entry);
    this.byLower.set(path.toLowerCase(), entry);
  }

  get size(): number {
    return this.byPath.size;
  }

  all(): VFile[] {
    return [...this.byPath.values()];
  }

  get(path: string): VFile | undefined {
    return this.byLower.get(normalizePath(path).toLowerCase());
  }

  has(path: string): boolean {
    return this.get(path) !== undefined;
  }

  /** All files below `dir` (recursive). `dir` may be '' for everything. */
  listRecursive(dir: string): VFile[] {
    const prefix = dir ? normalizePath(dir).toLowerCase() + '/' : '';
    return this.all().filter((f) => f.path.toLowerCase().startsWith(prefix));
  }

  /** Direct children files of `dir` (non-recursive). */
  listDir(dir: string): VFile[] {
    const prefix = dir ? normalizePath(dir).toLowerCase() + '/' : '';
    return this.all().filter((f) => {
      const lower = f.path.toLowerCase();
      return lower.startsWith(prefix) && !lower.slice(prefix.length).includes('/');
    });
  }

  /** Immediate sub-directory names of `dir`. */
  listSubdirs(dir: string): string[] {
    const prefix = dir ? normalizePath(dir) + '/' : '';
    const lowerPrefix = prefix.toLowerCase();
    const out = new Set<string>();
    for (const f of this.all()) {
      if (!f.path.toLowerCase().startsWith(lowerPrefix)) continue;
      const rest = f.path.slice(prefix.length);
      const slash = rest.indexOf('/');
      if (slash > 0) out.add(rest.slice(0, slash));
    }
    return [...out];
  }

  /** Returns a new VirtualFs with `root/` stripped from every path under it. */
  rebase(root: string): VirtualFs {
    const clean = root ? normalizePath(root) : '';
    const prefix = clean ? clean.toLowerCase() + '/' : '';
    const out = new VirtualFs();
    for (const f of this.all()) {
      if (prefix && !f.path.toLowerCase().startsWith(prefix)) continue;
      out.add({ ...f, path: f.path.slice(prefix.length) });
    }
    return out;
  }
}

/** Create a lazily-read VFile from in-memory text (used by tests and single-file drops). */
export function memoryFile(path: string, content: string | Uint8Array): VFile {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  return {
    path: normalizePath(path),
    size: bytes.byteLength,
    text: async () => new TextDecoder('utf-8').decode(bytes),
    bytes: async () => bytes,
  };
}
