/**
 * Turns a picked photo into a small cover: decoded by the browser, drawn
 * onto a canvas at most 600 px tall and saved as JPEG. Re-encoding drops
 * anything hidden in the original file (location data and the like).
 */
export const MAX_PICK_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 600;

export class ImageError extends Error {}

export async function prepareCover(file: Blob, maxSide = MAX_SIDE): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new ImageError('That file isn’t an image.');
  if (file.size === 0 || file.size > MAX_PICK_BYTES) throw new ImageError('That image is too big (25 MB at most).');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageError('That image couldn’t be opened. Try a JPEG or PNG.');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageError('That image couldn’t be opened.');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new ImageError('That image couldn’t be saved.');
  return blob;
}
