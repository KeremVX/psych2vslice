/** Helpers for turning free-form Psych names into safe V-Slice identifiers. */

/**
 * Psych's `Paths.formatToSongPath` followed by a strict clean-up, so the result
 * is always a lower-case kebab-case id (`[a-z0-9_-]`) that is safe for file names.
 */
export function slugify(name: string, fallback = 'untitled'): string {
  const s = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .trim()
    .replace(/[\s~&;:<>#]+/g, '-')
    .replace(/[.,'"%?!]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || fallback;
}

/** "my-cool-mod" -> "MyCoolMod". Used for Haxe class names. */
export function toPascalCase(slug: string): string {
  const s = slug
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join('');
  return /^[0-9]/.test(s) ? `X${s}` : s || 'Unnamed';
}

/** Returns `base`, or `base-2`, `base-3`, ... until it is not in `used`. The result is added to `used`. */
export function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  used.add(id);
  return id;
}

/** Escapes a string for use inside a double-quoted Haxe string literal. */
export function haxeString(s: string): string {
  return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '') + '"';
}
