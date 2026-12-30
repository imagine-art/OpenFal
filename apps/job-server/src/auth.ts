import type { IncomingMessage } from 'node:http';

const PRINCIPAL = Symbol('openfal principal');

declare module 'node:http' {
  interface IncomingMessage {
    [PRINCIPAL]?: string;
  }
}

export function setPrincipal(req: IncomingMessage, name: string): void {
  req[PRINCIPAL] = name;
}

export function principal(req: IncomingMessage): string | undefined {
  return req[PRINCIPAL];
}
