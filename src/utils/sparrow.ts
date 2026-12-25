/** Tiny Sparrow v2 (Starling) XML reader - just enough to measure character frames. */

export interface SparrowFrame {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Trim offsets (0 when the sheet was exported untrimmed). */
  frameX: number;
  frameY: number;
  /** Untrimmed logical size; falls back to `width` / `height`. */
  frameWidth: number;
  frameHeight: number;
}

function parseAttrs(src: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) attrs[m[1]] = m[2] ?? m[3] ?? '';
  return attrs;
}

export function parseSparrowXml(xml: string): SparrowFrame[] {
  const frames: SparrowFrame[] = [];
  const re = /<SubTexture\b([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const a = parseAttrs(m[1]);
    if (a.name === undefined) continue;
    const num = (k: string, d = 0) => {
      const n = parseFloat(a[k]);
      return Number.isFinite(n) ? n : d;
    };
    const width = num('width');
    const height = num('height');
    frames.push({
      name: a.name,
      x: num('x'),
      y: num('y'),
      width,
      height,
      frameX: num('frameX'),
      frameY: num('frameY'),
      frameWidth: num('frameWidth', width),
      frameHeight: num('frameHeight', height),
    });
  }
  return frames;
}

/** Logical (untrimmed) size of the first frame whose name starts with `prefix`. */
export function frameSizeForPrefix(frames: SparrowFrame[], prefix: string): { w: number; h: number } | null {
  const hit = frames.find((f) => f.name.startsWith(prefix));
  return hit ? { w: hit.frameWidth, h: hit.frameHeight } : null;
}
