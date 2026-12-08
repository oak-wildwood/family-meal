/**
 * A photo the owner picks, made ready for the `recipe-photos` bucket in the browser: at most
 * 1600px on its longest side, saved as JPEG. A phone photo is often larger than the bucket's
 * 5 MB limit, and far larger than a recipe page needs. Redrawing it also drops its metadata,
 * such as where it was taken.
 */

export const MAX_SIDE = 1600;

/** Raised when the browser can't read the file as an image (HEIC on some browsers, say). */
export class PhotoFileError extends Error {}

/** The size to draw at: the same shape, the longest side no more than `max`. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): [number, number] {
  const scale = Math.min(1, max / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

export async function preparePhoto(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoFileError('That file isn’t a photo this browser can read. Try a JPEG or PNG.');
  }
  const [width, height] = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  );
  if (!blob) throw new PhotoFileError('The photo couldn’t be prepared. Try another one.');
  return blob;
}
