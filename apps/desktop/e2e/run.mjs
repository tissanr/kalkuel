// Desktop e2e: runs the real app through tauri-driver + WebdriverIO.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { remote } from 'webdriverio';

const desktop = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(desktop, 'src-tauri', 'target', 'debug', 'kalkuel-desktop');

const has = (cmd) => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;
if (!has('tauri-driver') || !process.env.DISPLAY) {
  console.log('test:desktop skipped: needs tauri-driver on PATH and a DISPLAY (Linux only).');
  process.exit(0);
}

const build = spawnSync('npx', ['tauri', 'build', '--debug', '--no-bundle'], { cwd: desktop, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

async function type(b, text) {
  // start from an empty document (the app opens with an example otherwise)
  await b.$('.cm-content').waitForExist();
  await b.execute(() => localStorage.setItem('kalkuel:doc', ''));
  await b.refresh();
  const editor = await b.$('.cm-content');
  await editor.waitForExist();
  await editor.click();
  await editor.addValue(text); // element send-keys: repeated characters survive
}

const tests = {
  async 'shows the result of a calculation'(b) {
    await type(b, '19.99 € * 3');
    await b.waitUntil(async () => (await b.$('.cm-calc-result').getProperty('textContent')) === '€59.97', {
      timeoutMsg: 'no €59.97',
    });
  },
  async 'prose gets no result'(b) {
    await type(b, 'This is prose.\uE0072 + 2'); // \uE007 = Enter key
    await b.waitUntil(async () => (await b.$$('.cm-line')).length === 2, { timeoutMsg: 'expected two lines' });
    const [prose, calc] = await b.$$('.cm-line');
    await b.waitUntil(async () => (await calc.$('.cm-calc-result').getProperty('textContent')) === '4', {
      timeoutMsg: 'no 4 on the calculation line',
    });
    assert.equal((await prose.$$('.cm-calc-result')).length, 0, 'prose line has a result');
  },
  async 'theme toggle works'(b) {
    const btn = await b.$('#btn-theme');
    const seen = new Set();
    for (let i = 0; i < 3; i++) {
      await btn.click();
      await b.pause(200);
      seen.add(await b.$('html').getAttribute('data-theme'));
    }
    assert.ok(seen.has('dark') && seen.has('light'), `themes seen: ${[...seen]}`);
  },
};

// Tests started with a file on the command line.
const fileTests = {
  async 'opens the file given at launch'(b) {
    await b.waitUntil(async () => (await b.$('.cm-calc-result').getProperty('textContent')) === '€59.97', {
      timeoutMsg: 'no €59.97 from the file',
    });
    assert.equal(await b.$('#filename').getProperty('textContent'), 'launch.md');
  },
  async 'Ctrl+S writes back to the file'(b, file) {
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'launch.md', {
      timeoutMsg: 'file not opened',
    });
    await (await b.$('.cm-content')).click();
    await b.keys(['Control', 'End']);
    await b.keys('\nsaved = 7');
    await b.keys(['Control', 's']);
    await b.waitUntil(() => readFileSync(file, 'utf8').includes('saved = 7'), { timeoutMsg: 'file not written' });
  },
};

// Resolves once tauri-driver accepts connections; fails if it exits or takes too long.
async function driverReady(driver, port = 4444, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (driver.exitCode !== null) throw new Error(`tauri-driver exited with ${driver.exitCode}`);
    const ok = await new Promise((r) => {
      const sock = connect(port, '127.0.0.1');
      sock.once('connect', () => (sock.destroy(), r(true)));
      sock.once('error', () => r(false));
    });
    if (ok) return;
    if (Date.now() > deadline) throw new Error(`tauri-driver not listening on ${port} after ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function run(name, fn, file) {
  // clean data directory per test: the app inherits it from tauri-driver
  const data = mkdtempSync(join(tmpdir(), 'kalkuel-e2e-'));
  const driver = spawn('tauri-driver', [], {
    stdio: 'inherit',
    env: { ...process.env, XDG_DATA_HOME: data, XDG_CONFIG_HOME: data, XDG_CACHE_HOME: data },
  });
  let b;
  try {
    await driverReady(driver);
    b = await remote({
      hostname: '127.0.0.1',
      port: 4444,
      logLevel: 'error',
      capabilities: { 'wdio:enforceWebDriverClassic': true, 'tauri:options': { application: app, args: file ? [file] : [] } },
    });
    await fn(b, file);
    console.log(`ok   ${name}`);
    return true;
  } catch (e) {
    console.log(`FAIL ${name}\n${e.stack ?? e}`);
    return false;
  } finally {
    await b?.deleteSession().catch(() => {});
    driver.kill();
    // the app may still be writing while it shuts down
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  if (!(await run(name, fn))) failed++;
}
for (const [name, fn] of Object.entries(fileTests)) {
  const dir = mkdtempSync(join(tmpdir(), 'kalkuel-file-'));
  const file = join(dir, 'launch.md');
  writeFileSync(file, '19.99 € * 3\n');
  if (!(await run(name, fn, file))) failed++;
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
