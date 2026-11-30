import { randomUUID } from 'node:crypto';
import { PHOTO_BUCKET } from '../../app/recipes/recipe-store';

/**
 * Copies an imported recipe's main photo into the `recipe-photos` bucket, so a draft (and
 * the recipe published from it) never hotlinks another site's image. Best effort: any
 * failure means the draft simply starts without a photo, and the owner can add one.
 */

/** The bucket's own limit (supabase/migrations/…_create_recipe_photos_bucket.sql). */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** Imported photos live under this prefix; ones the owner uploads, under `uploads/`. */
export const IMPORTED_PREFIX = 'imports/';

export interface PhotoFile {
  contentType: string;
  body: Uint8Array;
}

export interface PhotoDeps {
  supabaseUrl: string;
  anonKey: string;
  /** The SSRF-guarded fetch (safeFetchBytes in production). */
  fetchFile: (url: string) => Promise<PhotoFile>;
  fetch: typeof fetch;
}

const TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export type PhotoType = keyof typeof TYPES;

/**
 * What the bytes actually are, from their first few bytes. A site's Content-Type is not
 * trusted: an HTML error page served as image/jpeg is not stored as a photo.
 */
export function sniffPhoto(bytes: Uint8Array): PhotoType | null {
  const at = (i: number) => bytes[i];
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => at(i) === b))
    return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * Fetches the photo and stores it as the signed-in owner (the bucket's insert policy).
 * The new object's path, or null when there was nothing usable to store.
 */
export async function copyPhoto(
  photoUrl: string,
  token: string,
  deps: PhotoDeps,
): Promise<string | null> {
  try {
    const file = await deps.fetchFile(photoUrl);
    if (file.body.length === 0 || file.body.length > MAX_PHOTO_BYTES) return null;
    const type = sniffPhoto(file.body);
    if (!type) return null;
    const path = `${IMPORTED_PREFIX}${randomUUID()}.${TYPES[type]}`;
    const res = await deps.fetch(objectUrl(deps.supabaseUrl, path), {
      method: 'POST',
      headers: {
        apikey: deps.anonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': type,
        'Cache-Control': 'max-age=31536000',
        'x-upsert': 'false',
      },
      body: file.body as BodyInit,
    });
    if (!res.ok) {
      console.error(`photo upload failed: storage answered ${res.status}`);
      return null;
    }
    return path;
  } catch {
    return null;
  }
}

/** Removes a photo stored for a draft that was never created. Best effort. */
export async function removePhoto(path: string, token: string, deps: PhotoDeps): Promise<void> {
  try {
    await deps.fetch(objectUrl(deps.supabaseUrl, path), {
      method: 'DELETE',
      headers: { apikey: deps.anonKey, Authorization: `Bearer ${token}` },
    });
  } catch {
    // An unused photo is harmless.
  }
}

function objectUrl(supabaseUrl: string, path: string): string {
  return `${supabaseUrl}/storage/v1/object/${PHOTO_BUCKET}/${path}`;
}
