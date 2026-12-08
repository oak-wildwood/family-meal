import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { NEVER, of, throwError } from 'rxjs';
import { SUPABASE_CONFIG } from '@shared/supabase-config';

/** A Supabase config that points nowhere; stories answer every request themselves. */
export const storySupabaseConfig = {
  provide: SUPABASE_CONFIG,
  useValue: { url: 'https://stories.example.test', anonKey: 'story-anon-key' },
};

/** Answers every HTTP request with `body`, so a story never reaches the network. */
export const respondWith =
  (body: unknown): HttpInterceptorFn =>
  () =>
    of(new HttpResponse({ status: 200, body }));

/** Leaves every request pending, for loading states. */
export const neverRespond: HttpInterceptorFn = () => NEVER;

/** Fails every request the way an unreachable database does. */
export const failWith =
  (status = 503): HttpInterceptorFn =>
  (req) =>
    throwError(() => new HttpErrorResponse({ status, url: req.url }));
