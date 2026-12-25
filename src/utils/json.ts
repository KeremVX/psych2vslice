export type ParseResult = { ok: true; value: unknown } | { ok: false; error: string };

/**
 * Tolerant JSON parser for Psych Engine files.
 *
 * Psych itself trims everything after the last closing brace (editors sometimes
 * leave NUL bytes or stray characters there) and many hand-edited files contain
 * trailing commas, so both are repaired before giving up.
 */
export function parseJsonLoose(text: string): ParseResult {
  let src = text.replace(/^\uFEFF/, '').trim();
  const lastBrace = Math.max(src.lastIndexOf('}'), src.lastIndexOf(']'));
  if (lastBrace >= 0) src = src.slice(0, lastBrace + 1);
  try {
    return { ok: true, value: JSON.parse(src) };
  } catch (first) {
    try {
      return { ok: true, value: JSON.parse(src.replace(/,\s*([}\]])/g, '$1')) };
    } catch {
      return { ok: false, error: first instanceof Error ? first.message : String(first) };
    }
  }
}

/** Pretty JSON with a trailing newline, as the game's own tools write it. */
export function stringifyJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n';
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function asNumber(v: unknown, fallback: number): number {
  const n = typeof v === 'string' ? parseFloat(v) : (v as number);
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

/** Reads `[x, y]` from arbitrary data, falling back to `fallback` for anything malformed. */
export function asVec2(v: unknown, fallback: [number, number] = [0, 0]): [number, number] {
  if (!Array.isArray(v)) return [fallback[0], fallback[1]];
  return [asNumber(v[0], fallback[0]), asNumber(v[1], fallback[1])];
}
