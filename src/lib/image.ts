/**
 * Turns a picked photo into a small cover: decoded by the browser, drawn
 * onto a canvas at most 600 px tall and saved as JPEG. Re-encoding drops
 * anything hidden in the original file (location data and the like).
 */
export const MAX_PICK_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 600;

export class ImageError extends Error {}

async function open(file: Blob): Promise<ImageBitmap> {
  if (!file.type.startsWith('image/')) throw new ImageError('That file isn’t an image.');
  if (file.size === 0 || file.size > MAX_PICK_BYTES) throw new ImageError('That image is too big (25 MB at most).');
  try {
    return await createImageBitmap(file);
  } catch {
    throw new ImageError('That image couldn’t be opened. Try a JPEG or PNG.');
  }
}

/** Saves part of the picture as a JPEG, its longer side at most `maxSide`. */
async function save(bitmap: ImageBitmap, x: number, y: number, w: number, h: number, maxSide: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageError('That image couldn’t be opened.');
  ctx.drawImage(bitmap, x, y, w, h, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new ImageError('That image couldn’t be saved.');
  return blob;
}

export async function prepareCover(file: Blob, maxSide = MAX_SIDE): Promise<Blob> {
  const bitmap = await open(file);
  try {
    return await save(bitmap, 0, 0, bitmap.width, bitmap.height, maxSide);
  } finally {
    bitmap.close();
  }
}

/** The photo turned by quarter turns, clockwise. */
export async function turnPhoto(file: Blob, quarters: number, maxSide: number): Promise<CroppedPhoto> {
  const bitmap = await open(file);
  try {
    const { width: w, height: h } = bitmap;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const side = quarters % 2 !== 0;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((side ? h : w) * scale));
    canvas.height = Math.max(1, Math.round((side ? w : h) * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ImageError('That image couldn’t be opened.');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((quarters * Math.PI) / 2);
    ctx.scale(scale, scale);
    ctx.drawImage(bitmap, -w / 2, -h / 2);
    const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!image) throw new ImageError('That image couldn’t be saved.');
    return { image, tall: side ? w / h : h / w };
  } finally {
    bitmap.close();
  }
}

export interface CroppedPhoto {
  image: Blob;
  /** Height divided by width. */
  tall: number;
}

/** Cuts parts out of one photo, each given as shares (0 to 1) of its width and height. */
export async function cropPhoto(file: Blob, parts: readonly { x: number; y: number; w: number; h: number }[], maxSide: number): Promise<CroppedPhoto[]> {
  const bitmap = await open(file);
  try {
    const out: CroppedPhoto[] = [];
    for (const p of parts) {
      const w = p.w * bitmap.width;
      const h = p.h * bitmap.height;
      out.push({ image: await save(bitmap, p.x * bitmap.width, p.y * bitmap.height, w, h, maxSide), tall: h / w });
    }
    return out;
  } finally {
    bitmap.close();
  }
}
