import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';

/**
 * Fetches a page for the importer without letting a link reach inside the network the
 * server runs in (SSRF). `POST /api/import` fetches whatever URL it is handed, so:
 *
 * - only http and https, on their default ports;
 * - every address a hostname resolves to is checked *when the socket connects* (the
 *   lookup is ours), so a name can't resolve to a public address for a check and a
 *   private one for the connection (DNS rebinding);
 * - redirects are followed by hand, at most `maxRedirects`, each one checked the same way;
 * - the whole fetch has a deadline, and the body a size cap.
 */

/** Ranges no import has any business reaching: loopback, private, link-local, metadata, reserved. */
const BLOCKED = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  BLOCKED.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  BLOCKED.addSubnet(net, prefix, 'ipv6');
}

/** True when an address is on the public internet. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  if (family === 6) {
    // An IPv4 address written as IPv6 (::ffff:10.0.0.1) is judged as the IPv4 address.
    const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicAddress(mapped[1]);
    if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/i.test(address)) return false;
    return !BLOCKED.check(address, 'ipv6');
  }
  return !BLOCKED.check(address, 'ipv4');
}

export type FetchFailure =
  | 'bad_url' // not an http(s) URL on a default port
  | 'forbidden_address' // resolves to a private or reserved address
  | 'too_many_redirects'
  | 'timeout'
  | 'too_large'
  | 'network' // DNS failure, refused, reset
  | 'http_error'; // a status other than 2xx

export class SafeFetchError extends Error {
  constructor(
    readonly reason: FetchFailure,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  /** Which resolved addresses may be connected to. Tests narrow it; production uses the default. */
  isAllowed?: (address: string) => boolean;
  /** Allow non-default ports. Tests only. */
  anyPort?: boolean;
}

export interface FetchedPage {
  /** Where the page ended up, after redirects. */
  url: string;
  status: number;
  contentType: string;
  body: string;
}

const USER_AGENT = 'Mozilla/5.0 (compatible; FamilyMealImporter/1.0; +recipe import)';

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<FetchedPage> {
  const page = await safeFetchBytes(rawUrl, options, PAGE_ACCEPT);
  return { ...page, body: page.body.toString('utf8') };
}

/** A fetched file's raw bytes, such as a recipe photo. Same guards as `safeFetch`. */
export interface FetchedFile {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

const PAGE_ACCEPT = 'text/html,application/xhtml+xml,application/ld+json;q=0.9,*/*;q=0.5';

export async function safeFetchBytes(
  rawUrl: string,
  options: SafeFetchOptions = {},
  accept = '*/*',
): Promise<FetchedFile> {
  const {
    timeoutMs = 8000,
    maxBytes = 3 * 1024 * 1024,
    maxRedirects = 3,
    isAllowed = isPublicAddress,
    anyPort = false,
  } = options;
  const deadline = Date.now() + timeoutMs;
  let url = checkUrl(rawUrl, anyPort);
  for (let hop = 0; ; hop++) {
    const res = await get(url, { deadline, maxBytes, isAllowed, accept });
    if (res.status >= 300 && res.status < 400 && res.location) {
      if (hop >= maxRedirects) throw new SafeFetchError('too_many_redirects', 'Too many redirects');
      url = checkUrl(new URL(res.location, url).href, anyPort);
      continue;
    }
    if (res.status < 200 || res.status >= 300) {
      throw new SafeFetchError('http_error', `The site answered ${res.status}`, res.status);
    }
    return { url: url.href, status: res.status, contentType: res.contentType, body: res.body };
  }
}

/**
 * Follows a short link's redirects only while `isShortener` says the address is still the
 * shortener's own, and returns the first address past it without fetching that one. Null
 * when the shortener answers with a page instead of a redirect. Same guards as `safeFetch`.
 */
export async function safeUnshorten(
  rawUrl: string,
  isShortener: (url: URL) => boolean,
  options: SafeFetchOptions = {},
): Promise<string | null> {
  const {
    timeoutMs = 5000,
    maxBytes = 1024 * 1024,
    maxRedirects = 4,
    isAllowed = isPublicAddress,
    anyPort = false,
  } = options;
  const deadline = Date.now() + timeoutMs;
  let url = checkUrl(rawUrl, anyPort);
  for (let hop = 0; isShortener(url); hop++) {
    if (hop >= maxRedirects) throw new SafeFetchError('too_many_redirects', 'Too many redirects');
    const res = await get(url, { deadline, maxBytes, isAllowed, accept: PAGE_ACCEPT });
    if (res.status < 300 || res.status >= 400 || !res.location) return null;
    url = checkUrl(new URL(res.location, url).href, anyPort);
  }
  return url.href;
}

function checkUrl(raw: string, anyPort: boolean): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchError('bad_url', 'Not a link');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SafeFetchError('bad_url', 'Only http and https links can be imported');
  }
  if (url.username || url.password)
    throw new SafeFetchError('bad_url', 'Links with a password are not imported');
  if (url.port && !anyPort)
    throw new SafeFetchError('bad_url', 'Links on other ports are not imported');
  // A literal address skips DNS, so check it here; the lookup below checks names.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublicAddress(host) && !anyPort) {
    throw new SafeFetchError('forbidden_address', 'That address is not on the public internet');
  }
  return url;
}

interface RawResponse {
  status: number;
  location?: string;
  contentType: string;
  body: Buffer;
}

function get(
  url: URL,
  {
    deadline,
    maxBytes,
    isAllowed,
    accept,
  }: { deadline: number; maxBytes: number; isAllowed: (a: string) => boolean; accept: string },
): Promise<RawResponse> {
  return new Promise((settle, fail) => {
    // The socket timeout below only catches a silent connection; a server that drips its
    // headers a byte at a time would keep it alive. This one ends the wait at the deadline
    // whatever arrives. Once headers are in, readBody enforces the same deadline.
    let hard: ReturnType<typeof setTimeout> | undefined;
    const resolve = (value: RawResponse) => {
      clearTimeout(hard);
      settle(value);
    };
    const reject = (error: unknown) => {
      clearTimeout(hard);
      fail(error);
    };
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new SafeFetchError('timeout', 'The site took too long'));

    const host = url.hostname.replace(/^\[|\]$/g, '');
    const literal = isIP(host) !== 0;
    if (literal && !isAllowed(host)) {
      return reject(
        new SafeFetchError('forbidden_address', 'That address is not on the public internet'),
      );
    }

    // Runs at connect time, for this exact connection: resolve, then refuse unless every
    // address is allowed (a name that resolves to one private address is refused outright).
    const lookup = (
      hostname: string,
      opts: object,
      callback: (
        err: NodeJS.ErrnoException | null,
        address: string | LookupAddress[],
        family?: number,
      ) => void,
    ) => {
      dnsLookup(hostname, { all: true }, (err, addresses) => {
        if (err) return callback(err, []);
        const bad = addresses.find((a) => !isAllowed(a.address));
        if (bad || addresses.length === 0) {
          const error = new SafeFetchError(
            'forbidden_address',
            'That address is not on the public internet',
          );
          return callback(error as unknown as NodeJS.ErrnoException, []);
        }
        if ((opts as { all?: boolean }).all) return callback(null, addresses);
        callback(null, addresses[0].address, addresses[0].family);
      });
    };

    const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const req = request(
      url,
      {
        method: 'GET',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: accept,
          'Accept-Encoding': 'gzip, deflate, br',
          'Accept-Language': 'en',
        },
        ...(literal ? {} : { lookup }),
        timeout: remaining,
      },
      (res) => {
        clearTimeout(hard);
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers['content-type'] ?? '');
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({
            status,
            location: res.headers.location,
            contentType,
            body: Buffer.alloc(0),
          });
        }
        readBody(res, maxBytes, deadline).then(
          (body) => resolve({ status, contentType, body }),
          reject,
        );
      },
    );
    hard = setTimeout(
      () => req.destroy(new SafeFetchError('timeout', 'The site took too long')),
      remaining,
    );
    req.on('timeout', () => req.destroy(new SafeFetchError('timeout', 'The site took too long')));
    req.on('error', (err) => {
      if (err instanceof SafeFetchError) return reject(err);
      const cause = (err as { cause?: unknown }).cause;
      if (cause instanceof SafeFetchError) return reject(cause);
      reject(
        new SafeFetchError(
          'network',
          `Couldn't reach the site (${(err as NodeJS.ErrnoException).code ?? err.message})`,
        ),
      );
    });
    req.end();
  });
}

function readBody(res: IncomingMessage, maxBytes: number, deadline: number): Promise<Buffer> {
  const declared = Number(res.headers['content-length']);
  if (declared > maxBytes) {
    res.destroy();
    return Promise.reject(new SafeFetchError('too_large', 'The page is too large to import'));
  }
  const encoding = String(res.headers['content-encoding'] ?? '').toLowerCase();
  let stream: Readable = res;
  if (encoding === 'gzip' || encoding === 'x-gzip') stream = res.pipe(createGunzip());
  else if (encoding === 'deflate') stream = res.pipe(createInflate());
  else if (encoding === 'br') stream = res.pipe(createBrotliDecompress());

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(
      () => fail(new SafeFetchError('timeout', 'The site took too long')),
      Math.max(0, deadline - Date.now()),
    );
    const fail = (error: Error) => {
      clearTimeout(timer);
      res.destroy();
      stream.destroy();
      reject(error);
    };
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Counted after decompression, so a small gzip bomb is capped too.
      if (size > maxBytes)
        return fail(new SafeFetchError('too_large', 'The page is too large to import'));
      chunks.push(chunk);
    });
    stream.on('end', () => {
      clearTimeout(timer);
      resolve(Buffer.concat(chunks));
    });
    stream.on('error', (err) =>
      fail(
        err instanceof SafeFetchError
          ? err
          : new SafeFetchError('network', 'The page could not be read'),
      ),
    );
  });
}
