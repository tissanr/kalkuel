import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The built CLI, exactly what `npm i -g` installs as `kalkuel`. */
export const BIN = fileURLToPath(new URL('../dist/kalkuel.mjs', import.meta.url));

export interface Run {
  stdout: string;
  stderr: string;
  code: number | null;
}

export const tmp = () => mkdtempSync(join(tmpdir(), 'kalkuel-test-'));

/** Writes `content` to a new temporary file and returns its path. */
export function file(name: string, content: string) {
  const p = join(tmp(), name);
  writeFileSync(p, content);
  return p;
}

/**
 * Runs `kalkuel args…` with `input` on stdin (a pipe, never a TTY).
 * By default it can't reach any exchange-rate server and uses an empty cache directory,
 * so results never depend on the network or on the day the test runs.
 */
export function kalkuel(args: string[], opts: { input?: string; env?: Record<string, string>; cacheDir?: string } = {}) {
  return new Promise<Run>((resolve) => {
    const child = spawn(process.execPath, [BIN, ...args], {
      env: {
        ...process.env,
        KALKUEL_CACHE_DIR: opts.cacheDir ?? tmp(),
        KALKUEL_RATES_URL: 'http://127.0.0.1:1/unreachable',
        NO_COLOR: '1',
        ...opts.env,
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.stdin.on('error', () => {}); // the CLI may exit without reading stdin
    child.stdin.end(opts.input ?? '');
    const timer = setTimeout(() => child.kill(), 10_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code });
    });
  });
}

/** A local exchange-rate server in the frankfurter.dev format that counts its requests. */
export async function ratesServer(reply: { status?: number; date?: string; rates?: Record<string, number> }) {
  let requests = 0;
  const server = createServer((_req, res) => {
    requests++;
    res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ base: 'EUR', date: reply.date ?? '2026-01-02', rates: reply.rates ?? {} }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/v1/latest?base=EUR`,
    get requests() {
      return requests;
    },
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
