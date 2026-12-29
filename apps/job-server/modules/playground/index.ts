import { readFileSync } from 'node:fs';
import type { Module, Route } from '../../src/types.ts';

function asset(path: string, file: string, type: string): Route {
  const body = readFileSync(new URL(file, import.meta.url));
  return {
    method: 'GET',
    path,
    handler: (_req, res) => {
      res.writeHead(200, {
        'content-type': type,
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'cache-control': 'no-cache',
      });
      res.end(body);
    },
  };
}

/** A web page at / for running models without writing code. */
const playground: Module = {
  id: 'playground',
  routes: [
    asset('/', 'page.html', 'text/html; charset=utf-8'),
    asset('/playground.js', 'app.js', 'text/javascript; charset=utf-8'),
    asset('/playground.css', 'style.css', 'text/css; charset=utf-8'),
  ],
};

export default playground;
