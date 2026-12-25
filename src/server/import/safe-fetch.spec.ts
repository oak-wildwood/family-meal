import { createServer, type Server } from 'node:http';
import {
  createServer as createTcpServer,
  type AddressInfo,
  type Server as TcpServer,
} from 'node:net';
import { gzipSync } from 'node:zlib';
import { SafeFetchError, isPublicAddress, safeFetch, safeUnshorten } from './safe-fetch';
import { isGoogleShareHop, isGoogleShareLink } from './share-link';

describe('isPublicAddress', () => {
  it('allows public addresses', () => {
    for (const a of ['93.184.215.14', '1.1.1.1', '2606:4700:4700::1111'])
      expect(isPublicAddress(a)).toBe(true);
  });

  it('refuses loopback, private, link-local, metadata and reserved addresses', () => {
    for (const a of [
      '127.0.0.1',
      '127.1.2.3',
      '10.0.0.1',
      '172.16.5.4',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
      '198.18.0.1',
      '::1',
      '::',
      'fe80::1',
      'fd00::1',
      'fc00::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '::ffff:7f00:1',
      '64:ff9b::a00:1',
      'not-an-ip',
    ]) {
      expect(isPublicAddress(a), a).toBe(false);
    }
  });
});

describe('safeFetch', () => {
  let server: Server;
  let base: string;
  let other: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const path = req.url ?? '/';
      if (path === '/page') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<h1>Soup</h1>');
      } else if (path === '/gzip') {
        res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
        res.end(gzipSync('<h1>Zipped</h1>'));
      } else if (path === '/hop') {
        res.writeHead(302, { location: '/page' });
        res.end();
      } else if (path === '/to-private') {
        res.writeHead(302, { location: `${other}/page` });
        res.end();
      } else if (path === '/loop') {
        res.writeHead(302, { location: '/loop' });
        res.end();
      } else if (path === '/big') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('x'.repeat(5000));
      } else if (path === '/slow') {
        setTimeout(() => res.end('late'), 2000);
      } else {
        res.writeHead(403);
        res.end('no');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
    const { port } = server.address() as AddressInfo;
    base = `http://127.0.0.1:${port}`;
    // Same server, an address the tests treat as private.
    other = `http://127.0.0.2:${port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  // Only 127.0.0.1 counts as public here, so 127.0.0.2 plays a private address.
  const opts = { isAllowed: (a: string) => a === '127.0.0.1', anyPort: true };

  const reason = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      expect(e).toBeInstanceOf(SafeFetchError);
      return (e as SafeFetchError).reason;
    }
    throw new Error('expected a failure');
  };

  it('fetches a page', async () => {
    const page = await safeFetch(`${base}/page`, opts);
    expect(page.body).toBe('<h1>Soup</h1>');
    expect(page.contentType).toBe('text/html');
  });

  it('unzips a compressed page', async () => {
    expect((await safeFetch(`${base}/gzip`, opts)).body).toBe('<h1>Zipped</h1>');
  });

  it('follows a redirect and reports where it ended up', async () => {
    const page = await safeFetch(`${base}/hop`, opts);
    expect(page.url).toBe(`${base}/page`);
  });

  it('refuses a redirect to a private address', async () => {
    expect(await reason(safeFetch(`${base}/to-private`, opts))).toBe('forbidden_address');
  });

  it('stops after too many redirects', async () => {
    expect(await reason(safeFetch(`${base}/loop`, { ...opts, maxRedirects: 2 }))).toBe(
      'too_many_redirects',
    );
  });

  describe('safeUnshorten', () => {
    const isHop = (u: URL) => u.pathname !== '/page';

    it('returns the first address past the shortener without fetching it', async () => {
      expect(await safeUnshorten(`${base}/hop`, isHop, opts)).toBe(`${base}/page`);
      // 127.0.0.2 would be refused if it were fetched.
      expect(await safeUnshorten(`${base}/to-private`, isHop, opts)).toBe(`${other}/page`);
    });

    it('answers null when the shortener shows a page instead', async () => {
      expect(await safeUnshorten(`${base}/big`, isHop, opts)).toBeNull();
    });

    it('stops on a loop, and refuses a private shortener', async () => {
      expect(await reason(safeUnshorten(`${base}/loop`, isHop, opts))).toBe('too_many_redirects');
      expect(await reason(safeUnshorten(`${other}/hop`, isHop, opts))).toBe('forbidden_address');
    });
  });

  it('caps the size', async () => {
    expect(await reason(safeFetch(`${base}/big`, { ...opts, maxBytes: 1000 }))).toBe('too_large');
  });

  it('gives up on a slow site', async () => {
    expect(await reason(safeFetch(`${base}/slow`, { ...opts, timeoutMs: 200 }))).toBe('timeout');
  });

  it('gives up on a site that drips its headers, even while bytes keep arriving', async () => {
    const drip: TcpServer = createTcpServer((socket) => {
      const head = 'HTTP/1.1 200 OK\r\nX-Slow: ' + 'a'.repeat(100);
      let i = 0;
      const timer = setInterval(() => {
        if (socket.destroyed || i >= head.length) return clearInterval(timer);
        socket.write(head[i++]);
      }, 50);
      socket.on('close', () => clearInterval(timer));
      socket.on('error', () => clearInterval(timer));
    });
    await new Promise<void>((resolve) => drip.listen(0, '127.0.0.1', resolve));
    const { port } = drip.address() as AddressInfo;
    const started = Date.now();
    try {
      expect(
        await reason(safeFetch(`http://127.0.0.1:${port}/`, { ...opts, timeoutMs: 400 })),
      ).toBe('timeout');
      expect(Date.now() - started).toBeLessThan(1500);
    } finally {
      await new Promise<void>((resolve) => drip.close(() => resolve()));
    }
  });

  it('reports the status of a refusal', async () => {
    const p = safeFetch(`${base}/nope`, opts);
    await expect(p).rejects.toMatchObject({ reason: 'http_error', status: 403 });
  });

  it('refuses private names and addresses with the default rules, before connecting', async () => {
    expect(await reason(safeFetch('http://localhost/'))).toBe('forbidden_address');
    expect(await reason(safeFetch('http://127.0.0.1/'))).toBe('forbidden_address');
    expect(await reason(safeFetch('http://169.254.169.254/latest/meta-data/'))).toBe(
      'forbidden_address',
    );
    expect(await reason(safeFetch('http://[::1]/'))).toBe('forbidden_address');
  });

  it('refuses other schemes, ports and credentials', async () => {
    expect(await reason(safeFetch('file:///etc/passwd'))).toBe('bad_url');
    expect(await reason(safeFetch('ftp://example.test/'))).toBe('bad_url');
    expect(await reason(safeFetch('https://example.test:8443/'))).toBe('bad_url');
    expect(await reason(safeFetch('https://user:pw@example.test/'))).toBe('bad_url');
    expect(await reason(safeFetch('not a url'))).toBe('bad_url');
  });
});

describe('share.google links', () => {
  it('are told apart from other links', () => {
    expect(isGoogleShareLink('https://share.google/abc123')).toBe(true);
    for (const url of ['https://share.google.example.test/abc', 'https://www.google.com/x', 'x'])
      expect(isGoogleShareLink(url), url).toBe(false);
  });

  it('pass through share.google and google.com only', () => {
    for (const url of ['https://share.google/abc', 'https://www.google.com/share.google?q=abc'])
      expect(isGoogleShareHop(new URL(url)), url).toBe(true);
    expect(isGoogleShareHop(new URL('https://recipes.example.test/google.com'))).toBe(false);
  });
});
