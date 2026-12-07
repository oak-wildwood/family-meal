import vercel from '../../../vercel.json';
import { KEEP_AWAKE_PATH, pingDatabase } from './keep-awake';

const config = { url: 'https://example.supabase.co', anonKey: 'anon-key' };

describe('pingDatabase', () => {
  it('reads one recipe id with the anon key', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const fetchFn = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return new Response('[]', { status: 200 });
    }) as typeof fetch;

    expect(await pingDatabase(config, fetchFn)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('https://example.supabase.co/rest/v1/recipes?select=id&limit=1');
    expect(calls[0][1]?.headers).toEqual({
      apikey: 'anon-key',
      Authorization: 'Bearer anon-key',
    });
  });

  it('says so when the database answers with an error', async () => {
    const fetchFn = (async () => new Response('paused', { status: 540 })) as typeof fetch;
    expect(await pingDatabase(config, fetchFn)).toBe(false);
  });

  it('says so when the request fails', async () => {
    const fetchFn = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    expect(await pingDatabase(config, fetchFn)).toBe(false);
  });
});

describe('the keep-awake cron', () => {
  it('calls the route the server answers', () => {
    // A renamed path would fall through to the SSR catch-all, and Supabase would pause.
    expect(vercel.crons.map((c) => c.path)).toContain(KEEP_AWAKE_PATH);
  });
});
