import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { file, kalkuel, ratesServer, tmp } from './helpers';

/**
 * Acceptance tests for the `kalkuel` command (ROADMAP.md).
 *
 * Each test runs the built CLI as a real process. A test tagged with a roadmap step
 * (`step('C1')`) is expected to fail until that step is done; the step deletes the tag.
 * (`it.fails` turns red as soon as a tagged test starts passing, so nothing goes unnoticed.)
 */
const step = (bug?: string) => (bug ? it.fails : it);

const BUDGET = `# Budget

rent = 1,250 €
utilities = 280 €
rent + utilities

That makes \`= rent * 12\` per year.
`;

describe('C1 · expressions', () => {
  step('C1')('prints the result of an expression', async () => {
    expect(await kalkuel(['19.99 € * 3'])).toMatchObject({ stdout: '€59.97\n', code: 0 });
  });
  step('C1')('joins several arguments with spaces', async () => {
    expect(await kalkuel(['2', '+', '3'])).toMatchObject({ stdout: '5\n', code: 0 });
  });
  step('C1')('calculates with exact decimals', async () => {
    expect(await kalkuel(['0.1 + 0.2'])).toMatchObject({ stdout: '0.3\n', code: 0 });
  });
  step('C1')('converts currencies (approximate rates when offline)', async () => {
    expect(await kalkuel(['10 € in USD'])).toMatchObject({ stdout: '$11.60\n', code: 0 });
  });
  step('C1')('--locale de uses German number format', async () => {
    expect(await kalkuel(['--locale', 'de', '1.234,5 + 1'])).toMatchObject({ stdout: '1.235,5\n', code: 0 });
  });
  step('C1')('an error goes to stderr with exit code 1', async () => {
    const r = await kalkuel(['1 / 0']);
    expect(r).toMatchObject({ stdout: '', code: 1 });
    expect(r.stderr).toContain('Division by zero');
  });
  step('C1')('text that is not a calculation is an error', async () => {
    const r = await kalkuel(['hello world']);
    expect(r).toMatchObject({ stdout: '', code: 1 });
    expect(r.stderr).toContain('Not a calculation');
  });
  step('C1')('--json prints the result as JSON', async () => {
    const r = await kalkuel(['--json', '2 + 3']);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ text: '5' });
  });
  step('C1')('--json prints an error as JSON with exit code 1', async () => {
    const r = await kalkuel(['--json', '1 / 0']);
    expect(r.code).toBe(1);
    expect(JSON.parse(r.stdout)).toEqual({ error: 'Division by zero' });
  });
});

describe('C1 · documents', () => {
  step('C1')('a file is printed with each result after its source', async () => {
    const r = await kalkuel([file('budget.md', BUDGET)]);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(`# Budget

rent = 1,250 € → €1,250.00
utilities = 280 € → €280.00
rent + utilities → €1,530.00

That makes \`= rent * 12\` → €15,000.00 per year.
`);
  });
  step('C1')('errors in a file are shown on their line, exit code stays 0', async () => {
    const r = await kalkuel([file('e.md', 'a = 2\n1 / 0\n')]);
    expect(r).toMatchObject({ stdout: 'a = 2 → 2\n1 / 0 → ⚠ Division by zero\n', code: 0 });
  });
  step('C1')('frontmatter sets the locale of a file', async () => {
    const r = await kalkuel([file('de.md', '---\nlocale: de\n---\n1.234,5 + 1\n')]);
    expect(r).toMatchObject({ stdout: '---\nlocale: de\n---\n1.234,5 + 1 → 1.235,5\n', code: 0 });
  });
  step('C1')('reads the document from stdin without arguments', async () => {
    const r = await kalkuel([], { input: 'a = 2\na * 3\n' });
    expect(r).toMatchObject({ stdout: 'a = 2 → 2\na * 3 → 6\n', code: 0 });
  });
  step('C1')('reads the document from stdin with "-"', async () => {
    const r = await kalkuel(['-'], { input: '10\n20\nsum\n' });
    expect(r).toMatchObject({ stdout: '10 → 10\n20 → 20\nsum → 30\n', code: 0 });
  });
  step('C1')('--json prints the results of a document', async () => {
    const r = await kalkuel(['--json', file('budget.md', BUDGET)]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({
      lines: [
        { line: 3, text: '€1,250.00' },
        { line: 4, text: '€280.00' },
        { line: 5, text: '€1,530.00' },
        { line: 7, inline: [{ text: '€15,000.00' }] },
      ],
      vars: { rent: '€1,250.00', utilities: '€280.00' },
    });
  });
  step('C1')('--json shows errors of a document', async () => {
    const r = await kalkuel(['--json', '-'], { input: '1 / 0\n' });
    expect(JSON.parse(r.stdout)).toEqual({ lines: [{ line: 1, error: 'Division by zero' }], vars: {} });
  });
  step('C1')('a missing .md file is an error with exit code 2', async () => {
    const r = await kalkuel([join(tmp(), 'missing.md')]);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/not found/i);
  });
});

describe('C1 · options', () => {
  step('C1')('--help shows the usage', async () => {
    const r = await kalkuel(['--help']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('Usage: kalkuel');
  });
  step('C1')('--version prints the version', async () => {
    const r = await kalkuel(['--version']);
    expect(r).toMatchObject({ stdout: '0.1.0\n', code: 0 });
  });
  step('C1')('an unknown option is an error with exit code 2', async () => {
    const r = await kalkuel(['--nope', '1 + 1']);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('Unknown option: --nope');
  });
});

describe('C2 · exchange rates', () => {
  step('C2')('loads live rates and caches them', async () => {
    const server = await ratesServer({ rates: { USD: 1.25 } });
    const cacheDir = tmp();
    try {
      const env = { KALKUEL_RATES_URL: server.url };
      expect(await kalkuel(['10 € in USD'], { env, cacheDir })).toMatchObject({ stdout: '$12.50\n', code: 0 });
      expect(existsSync(join(cacheDir, 'rates.json'))).toBe(true);
      expect(await kalkuel(['10 € in USD'], { env, cacheDir })).toMatchObject({ stdout: '$12.50\n', code: 0 });
      expect(server.requests).toBe(1); // second run: today's cache, no request
    } finally {
      await server.close();
    }
  });
  step('C2')('uses an old cache when the server fails', async () => {
    const server = await ratesServer({ status: 500 });
    const cacheDir = tmp();
    writeFileSync(
      join(cacheDir, 'rates.json'),
      JSON.stringify({ rates: { USD: 1.5 }, date: '2000-01-03', fetchedAt: '2000-01-03' }),
    );
    try {
      const r = await kalkuel(['10 € in USD'], { env: { KALKUEL_RATES_URL: server.url }, cacheDir });
      expect(r).toMatchObject({ stdout: '$15.00\n', code: 0 });
      expect(server.requests).toBe(1); // the cache was old, so it tried
    } finally {
      await server.close();
    }
  });
  step('C2')('falls back to approximate rates without server and cache, and says so', async () => {
    const server = await ratesServer({ status: 500 });
    try {
      const r = await kalkuel(['10 € in USD'], { env: { KALKUEL_RATES_URL: server.url } });
      expect(r).toMatchObject({ stdout: '$11.60\n', code: 0 });
      expect(r.stderr).toMatch(/approximate/i);
    } finally {
      await server.close();
    }
  });
  step('C2')('--offline never asks the server', async () => {
    const server = await ratesServer({ rates: { USD: 1.25 } });
    try {
      const r = await kalkuel(['--offline', '10 € in USD'], { env: { KALKUEL_RATES_URL: server.url } });
      expect(r).toMatchObject({ stdout: '$11.60\n', code: 0 });
      expect(server.requests).toBe(0);
    } finally {
      await server.close();
    }
  });
  step('C2')('calculations without currencies never ask the server', async () => {
    const server = await ratesServer({ rates: { USD: 1.25 } });
    try {
      expect(await kalkuel(['2 + 3'], { env: { KALKUEL_RATES_URL: server.url } })).toMatchObject({ stdout: '5\n' });
      expect(server.requests).toBe(0);
    } finally {
      await server.close();
    }
  });
});

describe('C3 · interactive REPL', () => {
  step('C3')('prints one result per line, nothing for prose', async () => {
    const r = await kalkuel(['--repl'], { input: 'a = 2\na * 3\nhello\n1 / 0\n' });
    expect(r).toMatchObject({ stdout: '2\n6\n⚠ Division by zero\n', code: 0 });
  });
  step('C3')('earlier lines count for sum and prev', async () => {
    const r = await kalkuel(['--repl'], { input: '10\n20\nsum\nprev * 2\n' });
    expect(r).toMatchObject({ stdout: '10\n20\n30\n60\n', code: 0 });
  });
  step('C3')(':clear forgets everything', async () => {
    const r = await kalkuel(['--repl'], { input: 'a = 2\n:clear\na + 1\n' });
    expect(r).toMatchObject({ stdout: '2\n⚠ Unknown: a\n', code: 0 });
  });
  step('C3')(':quit ends the session', async () => {
    const r = await kalkuel(['--repl'], { input: '1 + 1\n:quit\n2 + 2\n' });
    expect(r).toMatchObject({ stdout: '2\n', code: 0 });
  });
  step('C3')('--locale de works in the REPL', async () => {
    const r = await kalkuel(['--repl', '--locale', 'de'], { input: '1,5 * 2\n' });
    expect(r).toMatchObject({ stdout: '3\n', code: 0 });
  });
});

describe('T4 · kalkuel open', () => {
  /** A fake desktop app that records the arguments it was started with. */
  function fakeApp() {
    const dir = tmp();
    const log = join(dir, 'argv.json');
    const app = join(dir, 'fake-app.mjs');
    writeFileSync(
      app,
      `#!/usr/bin/env node\nimport { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)));\n`,
    );
    chmodSync(app, 0o755);
    return { app, log };
  }
  async function waitFor(p: string) {
    for (let i = 0; i < 50 && !existsSync(p); i++) await new Promise((r) => setTimeout(r, 100));
    return JSON.parse(readFileSync(p, 'utf8'));
  }

  step('T4')('starts the desktop app with the absolute path of the file', async () => {
    const { app, log } = fakeApp();
    const doc = file('budget.md', BUDGET);
    const r = await kalkuel(['open', doc], { env: { KALKUEL_APP: app } });
    expect(r.code).toBe(0);
    expect(await waitFor(log)).toEqual([doc]);
  });
  step('T4')('a missing file is an error with exit code 2', async () => {
    const { app } = fakeApp();
    const r = await kalkuel(['open', join(tmp(), 'missing.md')], { env: { KALKUEL_APP: app } });
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/not found/i);
  });
});
