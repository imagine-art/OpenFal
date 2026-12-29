import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError } from '../../src/errors.ts';
import { json, readBody } from '../../src/http.ts';
import type { Module, Route } from '../../src/types.ts';

const COOKIE = 'openfal_session';

const digest = (value: string) => createHash('sha256').update(value).digest();

function page(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  });
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to OpenFal</title>
<style>:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;max-width:320px;margin:15vh auto;padding:0 16px}input,button{box-sizing:border-box;width:100%;padding:8px;font:inherit;margin-top:8px}p{color:#dc2626}</style>
<h1>OpenFal</h1><p role="alert">${message}</p>
<form method="post" action="/login"><label>Access key<input type="password" name="key" required autofocus autocomplete="current-password"></label><button>Sign in</button></form>`);
}

/**
 * With OPENFAL_API_KEYS set, every request needs a key: a Bearer header for
 * programs, or a signed-in cookie for browsers.
 */
export function accessKeys(): Module {
  let keys: Buffer[] = [];
  // Cookies hold an HMAC of the key, never the key. A restart signs everyone out.
  const secret = randomBytes(32);
  let sessions: Buffer[] = [];

  const matches = (value: string, list: Buffer[]) => list.map((item) => timingSafeEqual(item, digest(value))).includes(true);
  const sessionFor = (key: string) => createHmac('sha256', secret).update(key).digest('hex');

  function allowed(req: IncomingMessage): boolean {
    const bearer = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (bearer && matches(bearer, keys)) return true;
    const cookie = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]+)`).exec(req.headers.cookie ?? '')?.[1];
    return Boolean(cookie && matches(cookie, sessions));
  }

  const routes: Route[] = [
    { method: 'GET', path: '/login', handler: (_req, res) => page(res, 200, '') },
    {
      method: 'POST',
      path: '/login',
      handler: async (req, res) => {
        const key = new URLSearchParams((await readBody(req, 4096)).toString('utf8')).get('key') ?? '';
        if (!keys.length) throw new HttpError(404, 'Access keys are not enabled');
        if (!matches(key, keys)) return page(res, 401, 'That key is not valid.');
        const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
        res.writeHead(303, { location: '/', 'set-cookie': `${COOKIE}=${sessionFor(key)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secure}` });
        res.end();
      },
    },
  ];

  return {
    id: 'access-keys',
    routes,
    init(app) {
      const list = (app.env.OPENFAL_API_KEYS ?? '').split(',').map((key) => key.trim()).filter(Boolean);
      if (app.env.OPENFAL_API_KEYS !== undefined && app.env.OPENFAL_API_KEYS !== '' && !list.length) {
        throw new Error('OPENFAL_API_KEYS is set but holds no key');
      }
      if (list.some((key) => key.length < 16)) throw new Error('Each key in OPENFAL_API_KEYS needs at least 16 characters');
      keys = list.map(digest);
      sessions = list.map((key) => digest(sessionFor(key)));
      if (keys.length) console.log(`access-keys: ${keys.length} key(s) required for every request`);
    },
    guard(req, res, url) {
      if (!keys.length || url.pathname === '/login' || allowed(req)) return false;
      if (url.pathname === '/' && req.headers.accept?.includes('text/html')) {
        res.writeHead(303, { location: '/login' });
        res.end();
      } else {
        res.setHeader('www-authenticate', 'Bearer');
        json(res, 401, { error: 'A valid access key is required' });
      }
      return true;
    },
  };
}

export default accessKeys();
