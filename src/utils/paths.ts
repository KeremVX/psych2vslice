/** Small POSIX-style path helpers that behave the same in the browser and in Node tests. */

/** Converts backslashes, collapses `//`, `.` and `..`, strips leading/trailing slashes. */
export function normalizePath(p: string): string {
  const out: string[] = [];
  for (const part of p.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      out.pop();
      continue;
    }
    out.push(part);
  }
  return out.join('/');
}

export function basename(p: string): string {
  return p.slice(p.lastIndexOf('/') + 1);
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
}

/** Lower-cased extension including the dot ('.png'), or '' when there is none. */
export function extname(p: string): string {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i <= 0 ? '' : b.slice(i).toLowerCase();
}

export function stripExt(p: string): string {
  const i = p.lastIndexOf('.');
  const s = p.lastIndexOf('/');
  return i > s + 1 ? p.slice(0, i) : p;
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.filter((p) => p !== '').join('/'));
}
