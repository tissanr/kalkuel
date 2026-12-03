// Desktop e2e: runs the real app through tauri-driver + WebdriverIO.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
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
    await type(b, 'This is prose. 2 + 2'); //  = Enter
    await b.$('.cm-calc-result').waitForExist();
    assert.equal((await b.$$('.cm-calc-result')).length, 1);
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

async function attempt(name, fn) {
  // clean data directory per test: the app inherits it from tauri-driver
  const data = mkdtempSync(join(tmpdir(), 'kalkuel-e2e-'));
  const driver = spawn('tauri-driver', [], {
    stdio: 'inherit',
    env: { ...process.env, XDG_DATA_HOME: data, XDG_CONFIG_HOME: data, XDG_CACHE_HOME: data },
  });
  await new Promise((r) => setTimeout(r, 1500));
  let b;
  try {
    b = await remote({
      hostname: '127.0.0.1',
      port: 4444,
      logLevel: 'error',
      capabilities: { 'wdio:enforceWebDriverClassic': true, 'tauri:options': { application: app } },
    });
    await fn(b);
    console.log(`ok   ${name}`);
    return true;
  } catch (e) {
    console.log(`FAIL ${name}\n${e.stack ?? e}`);
    return false;
  } finally {
    await b?.deleteSession().catch(() => {});
    driver.kill();
    rmSync(data, { recursive: true, force: true });
  }
}

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  // one retry: starting a GUI app under Xvfb is occasionally slow
  if (!(await attempt(name, fn)) && !(await attempt(`${name} (retry)`, fn))) failed++;
}
process.exit(failed ? 1 : 0);
