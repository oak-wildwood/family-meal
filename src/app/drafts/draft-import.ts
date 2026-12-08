import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@shared/auth/auth.service';

/** What `POST /api/import` answers (src/server/import). Each maps to one import state in the design. */
export type ImportResult =
  | { result: 'created'; draftId: string }
  /** The page has no recipe data. Next step: paste the recipe text. */
  | { result: 'no_recipe' }
  /** The pasted text has no ingredients or steps we could find. */
  | { result: 'unreadable_text' }
  /** The site refused or didn't load. Next step: retry, or paste. */
  | { result: 'blocked'; message: string }
  /** A Family Meal recipe. Next step: open it. */
  | { result: 'own_recipe'; path: string }
  /** Imported before. Next step: open the draft, or the published recipe. */
  | { result: 'already_imported'; draftId: string | null; slug: string | null };

/** A request the server refused outright: signed out, not a link, or drafts unavailable. */
export class ImportError extends Error {
  constructor(
    readonly code: 'signed_out' | 'bad_request' | 'bad_url' | 'unavailable' | 'offline',
    message: string,
  ) {
    super(message);
  }
}

export const IMPORT_PATH = '/api/import';

/** Calls the import endpoint as the signed-in owner. */
@Injectable({ providedIn: 'root' })
export class DraftImport {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /** Imports a shared or pasted link. */
  fromLink(url: string): Promise<ImportResult> {
    return this.post({ url });
  }

  /** Imports pasted recipe text; `url` is the card or page it came from, when there was one. */
  fromText(text: string, url?: string): Promise<ImportResult> {
    return this.post({ text, ...(url && { url }) });
  }

  private async post(body: object): Promise<ImportResult> {
    const token = await this.auth.accessToken();
    if (!token) throw new ImportError('signed_out', 'Sign in to import recipes.');
    try {
      return await firstValueFrom(
        this.http.post<ImportResult>(IMPORT_PATH, body, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        if (error.status === 0)
          throw new ImportError('offline', 'You’re offline. Try again when you’re connected.');
        const code = error.error?.error;
        const message = error.error?.message ?? 'The import failed. Try again.';
        throw new ImportError(
          ['signed_out', 'bad_request', 'bad_url'].includes(code) ? code : 'unavailable',
          message,
        );
      }
      throw error;
    }
  }
}
