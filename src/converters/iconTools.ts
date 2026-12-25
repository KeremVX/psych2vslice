import type { VFile } from '../types/project';

/**
 * Builds a Freeplay capsule icon (`images/freeplay/icons/<characterId>pixel.png`) from a Psych health icon.
 *
 * Psych icons are two frames side by side (normal | losing), each as wide as the sheet is tall,
 * so the left square is cropped and scaled to 50x50. This needs a browser canvas; in other
 * environments (unit tests, Node) it returns `null` and the icon is simply not generated.
 */
export async function createFreeplayIcon(file: VFile, size = 50): Promise<Uint8Array | null> {
  const g = globalThis as unknown as Record<string, any>;
  if (typeof g.createImageBitmap !== 'function') return null;
  try {
    const bytes = (await file.bytes()) as unknown as BlobPart;
    const bitmap: ImageBitmap = await g.createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const frame = Math.min(bitmap.width, bitmap.height);

    let canvas: any;
    if (typeof g.OffscreenCanvas === 'function') canvas = new g.OffscreenCanvas(size, size);
    else if (typeof g.document !== 'undefined') {
      canvas = g.document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
    } else return null;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bitmap, 0, 0, frame, frame, 0, 0, size, size);

    const blob: Blob | null =
      typeof canvas.convertToBlob === 'function'
        ? await canvas.convertToBlob({ type: 'image/png' })
        : await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
