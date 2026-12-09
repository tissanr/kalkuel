// Desktop e2e: runs the real app through tauri-driver + WebdriverIO.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

// Single-instance talks over the D-Bus session bus on Linux; start a private one if there is none.
let bus;
if (!process.env.DBUS_SESSION_BUS_ADDRESS) {
  bus = spawn('dbus-daemon', ['--session', '--nofork', '--print-address=1'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const address = await new Promise((resolve) => bus.stdout.once('data', (d) => resolve(String(d).trim())));
  process.env.DBUS_SESSION_BUS_ADDRESS = address;
  process.on('exit', () => bus.kill());
}

stopApps();
const build = spawnSync('npx', ['tauri', 'build', '--debug', '--no-bundle'], { cwd: desktop, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

/** Waits until the app has loaded its document. */
async function ready(b) {
  await b.$('body[data-ready]').waitForExist({ timeoutMsg: 'app did not load its document' });
}

/** File names in a folder, sorted. */
const files = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);

/** Types `text` at the end of the document. */
async function append(b, text) {
  await (await b.$('.cm-content')).click();
  await b.keys(['Control', 'End']);
  await b.keys(text);
}

/**
 * The app starts in Reveal: the toolbar is hidden, and a mouse move (also the real pointer over the
 * test window) shows it for 1.5 s and slides the tab bar down. Ctrl+Shift+B pins it shown; it toggles,
 * so press it again if that hid a pinned toolbar.
 */
async function pinToolbar(b) {
  const shown = () => b.execute(() => document.body.dataset.toolbar === 'always' || document.body.classList.contains('tb-shown'));
  await b.keys(['Control', 'Shift', 'b']);
  if (!(await shown())) await b.keys(['Control', 'Shift', 'b']);
  await b.waitUntil(shown, { timeoutMsg: 'toolbar not pinned by Ctrl+Shift+B' });
  await b.pause(250); // the slide
}

/** Clicks a toolbar button (pins the toolbar first). */
async function click(b, sel) {
  await pinToolbar(b);
  await (await b.$(sel)).click();
}

async function type(b, text) {
  // start from a new, empty document (the app opens with an example otherwise)
  await ready(b);
  await click(b, '#btn-new');
  await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'Untitled.md', {
    timeoutMsg: 'New did not show Untitled.md',
  });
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
  async 'code font is JetBrains Mono, not a fallback'(b) {
    await ready(b);
    // a document from before the workspace: migrated into the store and shown
    await b.execute(() => localStorage.setItem('kalkuel:doc', '```calc\n1 + 1\n```\n'));
    await b.refresh();
    await b.waitUntil(async () => (await b.$$('.cm-md-codeblock')).length > 0, { timeoutMsg: 'no code block line' });
    await b.execute(() => {
      window.__font = 'pending';
      document.fonts.load('12px "JetBrains Mono Variable"', '0').then(
        () =>
          (window.__font =
            document.fonts.check('12px "JetBrains Mono Variable"', '0') &&
            [...document.fonts].some((f) => f.family.includes('JetBrains') && f.status === 'loaded')),
        () => (window.__font = false),
      );
    });
    await b.waitUntil(async () => (await b.execute(() => window.__font)) !== 'pending', { timeoutMsg: 'font load did not settle' });
    const loaded = await b.execute(() => window.__font);
    assert.equal(loaded, true, 'JetBrains Mono Variable is not loaded in the webview');
  },
  async 'starts scrolled to the top'(b) {
    await ready(b);
    await b.pause(500);
    assert.equal(await b.execute(() => document.querySelector('.cm-scroller').scrollTop), 0);
  },
  async 'the toolbar starts in Reveal, and the mode set on the settings page changes it'(b) {
    await ready(b);
    // the desktop app starts in Reveal: hidden until the mouse moves or Ctrl+Shift+B
    assert.equal(await b.$('body').getAttribute('data-toolbar'), 'reveal', 'not Reveal by default');
    await b.keys(['Control', ',']);
    await (await b.$('#st-toolbar')).selectByAttribute('value', 'off');
    await b.waitUntil(async () => !(await (await b.$('.bar')).isDisplayed()), { timeoutMsg: 'toolbar did not go away in off' });
    await (await b.$('#st-toolbar')).selectByAttribute('value', 'always');
    await b.waitUntil(async () => (await b.$('.bar')).isDisplayed(), { timeoutMsg: 'toolbar did not come back' });
  },
  async 'the app can be quit with Ctrl+Q when the toolbar is off'(b) {
    await ready(b);
    await b.execute(() => localStorage.setItem('kalkuel:appearance', JSON.stringify({ toolbar: 'off' })));
    await b.refresh();
    await ready(b);
    // WebDriver key events do not reach the native menu accelerator, so call what the menu runs for ⌘Q/Ctrl+Q.
    // Run it after this call has returned: quitting while WebDriver waits for the answer ends the session with an error.
    await b.execute(() => void setTimeout(() => window.__kalkuelClose(), 100));
    await b.waitUntil(async () => spawnSync('pgrep', ['-x', 'kalkuel-desktop']).status !== 0, {
      timeoutMsg: 'the app is still running after Ctrl+Q',
    });
  },
  async 'on Linux the toolbar has the ☰ menu (no native menu bar)'(b) {
    await ready(b);
    await click(b, '#btn-menu');
    const labels = await b.execute(() => [...document.querySelectorAll('.menu [role=menuitem]')].map((e) => e.firstChild.textContent));
    assert.deepEqual(labels.slice(0, 2), ['New Tab', 'Open…']);
    assert.equal(labels.at(-1), 'Quit');
    await b.keys(['Escape']);
  },
  async 'theme toggle works'(b) {
    const seen = new Set();
    for (const mode of ['light', 'dark']) {
      await click(b, '#btn-theme');
      await (await b.$(`[data-mode="${mode}"]`)).click();
      await b.pause(200);
      seen.add(await b.$('html').getAttribute('data-theme'));
      await click(b, '#btn-theme'); // close the popover
    }
    assert.ok(seen.has('dark') && seen.has('light'), `themes seen: ${[...seen]}`);
  },
  async 'typing creates <heading>.md in the documents folder'(b, _file, _env, docs) {
    await type(b, '# Einkaufmilk = 2 €');
    const einkauf = join(docs, 'Einkauf.md');
    await b.waitUntil(() => existsSync(einkauf) && readFileSync(einkauf, 'utf8') === '# Einkauf\nmilk = 2 €', {
      timeoutMsg: `no Einkauf.md with the text: ${files(docs)}`,
    });
    assert.ok(!files(docs).includes('Untitled.md'), `Untitled.md left: ${files(docs)}`);
    await b.waitUntil(async () => (await b.getTitle()) === 'Einkauf.md – Kalkül', { timeoutMsg: `title: ${await b.getTitle()}` });
    // and it is shown again after a restart of the page
    await b.refresh();
    await ready(b);
    assert.equal(await b.$('#filename').getProperty('textContent'), 'Einkauf.md');
  },
  async 'a theme file in Themes appears and applies; Save Current as Theme writes a file the check accepts'(b, _file, _env, docs) {
    await ready(b);
    const dir = join(docs, 'Themes');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'ocean.json'), JSON.stringify({ name: 'Ocean', light: { bg: '#eef6fb' }, dark: { bg: '#0d1b28' } }));
    writeFileSync(join(dir, 'bad.json'), JSON.stringify({ name: 'Bad', light: { bg: 'url(x)' } }));
    await b.execute(() => window.dispatchEvent(new Event('focus'))); // the app re-reads the folder on focus
    await click(b, '#btn-theme');
    const ocean = await b.$('[data-theme-id="ocean"]');
    await ocean.waitForExist({ timeoutMsg: 'ocean.json not listed' });
    assert.match(await (await b.$('.ap-bad')).getText(), /bad\.json/);
    await ocean.click();
    await b.waitUntil(
      async () => ['rgb(238, 246, 251)', 'rgb(13, 27, 40)'].includes(await b.execute(() => getComputedStyle(document.body).backgroundColor)),
      { timeoutMsg: 'theme not applied' },
    );
    await (await b.$('[data-save-open]')).click();
    const name = await b.$('#ap-save-name');
    await name.setValue('Saved one');
    await (await b.$('[data-save-do]')).click();
    await b.waitUntil(() => files(dir).includes('Saved one.json'), { timeoutMsg: `no Saved one.json: ${files(dir)}` });
    const saved = JSON.parse(readFileSync(join(dir, 'Saved one.json'), 'utf8'));
    assert.equal(saved.name, 'Saved one');
    assert.ok(saved.light.bg && saved.dark.bg && saved.light.result, 'colours missing');
    // the page read it back through its check, so it is listed
    await (await b.$('[data-theme-id="Saved one"]')).waitForExist({ timeoutMsg: 'saved theme not accepted' });
  },
  async 'Omarchy themes appear and Omarchy (system) follows the active theme'(b, _file, env) {
    await ready(b);
    const [config, share] = [env.KALKUEL_OMARCHY_DIR, env.KALKUEL_OMARCHY_SHARE];
    const theme = (base, id, bg, extra = '') => {
      mkdirSync(join(base, 'themes', id), { recursive: true });
      writeFileSync(join(base, 'themes', id, 'colors.toml'), `background = "${bg}"\nforeground = "#d0d0d0"\n${extra}`);
    };
    theme(share, 'one', '#101820');
    theme(share, 'two', '#201010');
    mkdirSync(join(config, 'current'), { recursive: true });
    writeFileSync(join(config, 'current/theme.name'), 'one\n');
    const bg = () => b.execute(() => getComputedStyle(document.body).backgroundColor);
    await b.execute(() => window.dispatchEvent(new Event('focus')));
    await click(b, '#btn-theme');
    await (await b.$('[data-theme-id="omarchy-system"]')).waitForExist({ timeoutMsg: 'Omarchy (system) not offered' });
    await (await b.$('[data-theme-id="omarchy-system"]')).click();
    await b.waitUntil(async () => (await bg()) === 'rgb(16, 24, 32)', { timeoutMsg: `one not applied: ${await bg()}` });
    // the active theme changes in the fake tree → Kalkül follows (on focus, or within 10 s)
    writeFileSync(join(config, 'current/theme.name'), 'two\n');
    await b.waitUntil(async () => (await bg()) === 'rgb(32, 16, 16)', { timeout: 15000, timeoutMsg: `two not followed: ${await bg()}` });
  },
  async 'on Omarchy, Omarchy (system) is the default theme and a theme switch shows at once'(b, _file, env) {
    const [config, share, state] = [env.KALKUEL_OMARCHY_DIR, env.KALKUEL_OMARCHY_SHARE, env.KALKUEL_OMARCHY_STATE];
    const theme = (id, bg) => {
      mkdirSync(join(share, 'themes', id), { recursive: true });
      writeFileSync(join(share, 'themes', id, 'colors.toml'), `background = "${bg}"\nforeground = "#d0d0d0"\n`);
    };
    theme('one', '#101820');
    theme('two', '#201010');
    mkdirSync(config, { recursive: true });
    mkdirSync(join(state, 'current'), { recursive: true }); // where Omarchy keeps the active theme now
    writeFileSync(join(state, 'current/theme.name'), 'one\n');
    // start again, now with Omarchy present (the watcher starts with the app)
    await b.deleteSession();
    stopApps();
    const b2 = await session();
    try {
      await ready(b2);
      const bg = () => b2.execute(() => getComputedStyle(document.body).backgroundColor);
      await b2.waitUntil(async () => (await bg()) === 'rgb(16, 24, 32)', { timeoutMsg: `not the Omarchy theme by default: ${await bg()}` });
      // a switch (as omarchy-theme-set writes it): shown without focus and long before the 10 s check
      writeFileSync(join(state, 'current/theme.name'), 'two\n');
      await b2.waitUntil(async () => (await bg()) === 'rgb(32, 16, 16)', { timeout: 3000, timeoutMsg: `switch not shown at once: ${await bg()}` });
    } finally {
      await b2.deleteSession().catch(() => {});
    }
  },
  async 'New creates a second file'(b, _file, _env, docs) {
    await type(b, '# One');
    await b.waitUntil(() => existsSync(join(docs, 'One.md')), { timeoutMsg: `no One.md: ${files(docs)}` });
    await click(b, '#btn-new');
    await b.waitUntil(() => files(docs).includes('Untitled.md'), { timeoutMsg: `no Untitled.md: ${files(docs)}` });
    assert.ok(files(docs).includes('One.md'), `One.md gone: ${files(docs)}`);
    assert.equal(readFileSync(join(docs, 'One.md'), 'utf8'), '# One');
  },
  async 'two tabs, switch, restart: both tabs are back'(b, _file, _env, docs) {
    await type(b, '# One');
    await b.waitUntil(() => existsSync(join(docs, 'One.md')), { timeoutMsg: `no One.md: ${files(docs)}` });
    await b.$('#tab-new').click();
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'Untitled.md', { timeoutMsg: 'no new tab' });
    await append(b, '# Two');
    await b.waitUntil(() => existsSync(join(docs, 'Two.md')), { timeoutMsg: `no Two.md: ${files(docs)}` });
    const names = () => b.execute(() => [...document.querySelectorAll('.tab-name')].map((t) => t.textContent).join());
    await b.waitUntil(async () => (await names()) === 'Welcome to Kalkül,One,Two', {
      timeoutMsg: `tabs: ${await names()}`,
    });
    await b.keys(['Control', '1']); // switch to the first tab
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'Welcome to Kalkül.md', { timeoutMsg: 'no switch' });
    await (await b.$$('.tab'))[1].click();
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'One.md', { timeoutMsg: 'click did not switch' });
    await b.refresh(); // restart of the page: same workspace state
    await ready(b);
    assert.equal(await b.$('#filename').getProperty('textContent'), 'One.md');
    assert.equal(await names(), 'Welcome to Kalkül,One,Two');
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
  async 'edits to a launched file are saved by themselves at its own path'(b, file, env, docs) {
    await b.waitUntil(async () => (await b.getTitle()) === 'launch.md – Kalkül', { timeoutMsg: `title: ${await b.getTitle()}` });
    await append(b, '\n# Heading\nt = 1');
    await b.waitUntil(() => readFileSync(file, 'utf8').includes('t = 1'), { timeoutMsg: 'file not written' });
    // never renamed, nothing added to the documents folder, no "unsaved" marker
    assert.ok(existsSync(file), 'launch.md was renamed');
    assert.deepEqual(files(dirname(file)), ['launch.md']);
    assert.deepEqual(files(docs), []);
    assert.equal(await b.getTitle(), 'launch.md – Kalkül');
  },
  async 'double-click on the tab name renames the file on disk'(b, file) {
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'launch.md', { timeoutMsg: 'file not opened' });
    await pinToolbar(b); // otherwise the pointer moving to the tab slides the toolbar in and the tab away
    await (await b.$('.tab.active .tab-name')).doubleClick();
    await (await b.$('.tab-rename')).waitForExist({ timeoutMsg: 'no rename field' });
    await b.keys('renamed'); // the name is selected: typing replaces it (WebDriver's clear would blur the field)
    await b.keys('');
    const renamed = join(dirname(file), 'renamed.md');
    await b.waitUntil(() => existsSync(renamed), { timeoutMsg: `not renamed: ${files(dirname(file))}` });
    assert.ok(!existsSync(file), 'launch.md still there');
    assert.equal(readFileSync(renamed, 'utf8'), '19.99 € * 3\n');
    assert.equal(await b.$('#filename').getProperty('textContent'), 'renamed.md');
    // and further edits go to the new name, which is no longer derived from a heading
    await append(b, '\n# Heading\nr = 1');
    await b.waitUntil(() => readFileSync(renamed, 'utf8').includes('r = 1'), { timeoutMsg: 'edit not written to renamed.md' });
    assert.deepEqual(files(dirname(file)), ['renamed.md']);
  },
  async 'a file changed on disk is reloaded when the tab has no edits'(b, file) {
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'launch.md', { timeoutMsg: 'file not opened' });
    await b.pause(1100); // a modification time that differs from the first one
    writeFileSync(file, '6 * 7\n');
    await b.execute(() => window.dispatchEvent(new Event('focus')));
    await b.waitUntil(async () => (await b.$('.cm-calc-result').getProperty('textContent')) === '42', { timeoutMsg: 'changed file not reloaded' });
  },
  async 'both changed: Kalkül writes its text next to the file and opens it'(b, file) {
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'launch.md', { timeoutMsg: 'file not opened' });
    await append(b, '\nmine = 1');
    writeFileSync(file, 'theirs\n'); // before the autosave
    const copy = join(dirname(file), 'launch (Kalkül).md');
    await b.waitUntil(() => existsSync(copy), { timeoutMsg: `no conflict file: ${files(dirname(file))}` });
    assert.equal(readFileSync(file, 'utf8'), 'theirs\n');
    assert.ok(readFileSync(copy, 'utf8').includes('mine = 1'));
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'launch (Kalkül).md', { timeoutMsg: 'copy not shown' });
    assert.ok((await b.$('#notice').getText()).includes('launch.md'), 'no notice');
  },
  async 'a second start with another file opens it in the running window'(b, file, env) {
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'launch.md', {
      timeoutMsg: 'first file not opened',
    });
    const other = join(dirname(file), 'other.md');
    writeFileSync(other, '6 * 7\n');
    // same environment as the first app (data dirs, D-Bus): the second start hands over and exits
    const second = spawnSync(app, [other], { env, timeout: 15000 });
    assert.equal(second.status, 0, `second start did not exit with 0: ${second.error ?? second.stderr}`);
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'other.md', {
      timeoutMsg: 'second file not shown in the first window',
    });
    await b.waitUntil(async () => (await b.$('.cm-calc-result').getProperty('textContent')) === '42', {
      timeoutMsg: 'no 42 from the second file',
    });
  },
  async 'a second start saves the edit to the first file before showing the second'(b, file, env) {
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'launch.md', {
      timeoutMsg: 'file not opened',
    });
    await append(b, '\nk = 7');
    const other = join(dirname(file), 'other.md');
    writeFileSync(other, '6 * 7\n');
    const second = spawnSync(app, [other], { env, timeout: 15000 });
    assert.equal(second.status, 0, `second start did not exit with 0: ${second.error ?? second.stderr}`);
    await b.waitUntil(async () => (await b.$('#filename').getProperty('textContent')) === 'other.md', {
      timeoutMsg: 'second file not shown',
    });
    assert.ok(readFileSync(file, 'utf8').includes('k = 7'), 'edit to launch.md lost');
  },
};

/** Escape closes the settings page. */
async function closeSettings(b) {
  await b.keys(''); // the WebDriver key code (a plain 'Escape' would be typed as text)
  await b.$('#settings').waitForExist({ reverse: true, timeoutMsg: 'the settings page did not close' });
}

/** Opens the settings page and waits until it shows `folder` as the documents folder. */
async function settingsShow(b, folder) {
  if (!(await b.$('#settings').isExisting())) await b.keys(['Control', ',']);
  const shown = () => b.$('.st-path').getProperty('textContent');
  await b.waitUntil(async () => (await shown()) === folder, { timeoutMsg: `the settings page does not show ${folder}` });
}

/** Writes `# One` (→ One.md in `docs`), then Settings → Documents → Change…; the answer comes from KALKUEL_MOVE_ANSWER. */
async function oneThenChange(b, docs, to) {
  await type(b, '# One');
  await b.waitUntil(() => existsSync(join(docs, 'One.md')), { timeoutMsg: `no One.md: ${files(docs)}` });
  mkdirSync(to, { recursive: true });
  await settingsShow(b, docs);
  await (await b.$('.st-docs-change')).click();
}

// Changing the documents folder: KALKUEL_PICK_FOLDER is what the folder dialog returns, KALKUEL_MOVE_ANSWER answers "move them?".
const folderTests = {
  async 'Move: the documents are in the new folder, not in the old one, and edits are written there'(b, _file, env, docs) {
    const to = env.KALKUEL_PICK_FOLDER;
    await oneThenChange(b, docs, to);
    await settingsShow(b, to);
    assert.deepEqual(files(to), ['One.md', 'Welcome to Kalkül.md']);
    assert.deepEqual(files(docs), []);
    assert.equal(readFileSync(join(to, 'One.md'), 'utf8'), '# One');
    await closeSettings(b);
    const names = () => b.execute(() => [...document.querySelectorAll('.tab-name')].map((t) => t.textContent).join());
    assert.equal(await names(), 'Welcome to Kalkül,One');
    assert.equal(await b.$('#filename').getProperty('textContent'), 'One.md');
    await append(b, 'x = 5'); //  = Enter key
    await b.waitUntil(() => existsSync(join(to, 'One.md')) && readFileSync(join(to, 'One.md'), 'utf8') === '# One\nx = 5', {
      timeoutMsg: `edit not written to the new folder: ${files(to)}`,
    });
    assert.deepEqual(files(docs), []);
  },
  async 'Move, then a restart: the new folder is used and the tabs are back'(b, _file, env, docs) {
    const to = env.KALKUEL_PICK_FOLDER;
    await oneThenChange(b, docs, to);
    await settingsShow(b, to);
    // a real restart of the app (same data folder, same KALKUEL_DOCS_DIR)
    await b.deleteSession();
    stopApps();
    const b2 = await session();
    try {
      await ready(b2);
      assert.equal(await b2.$('#filename').getProperty('textContent'), 'One.md');
      await settingsShow(b2, to);
      await closeSettings(b2);
      await type(b2, '# Two');
      await b2.waitUntil(() => existsSync(join(to, 'Two.md')), { timeoutMsg: `no Two.md in the new folder: ${files(to)}` });
      assert.deepEqual(files(docs), []);
    } finally {
      await b2.deleteSession().catch(() => {});
    }
  },
  async 'Leave: new documents go to the new folder, the old tabs still save to the old place'(b, _file, env, docs) {
    const to = env.KALKUEL_PICK_FOLDER;
    await oneThenChange(b, docs, to);
    await settingsShow(b, to);
    assert.deepEqual(files(docs), ['One.md', 'Welcome to Kalkül.md']);
    assert.deepEqual(files(to), []);
    await closeSettings(b);
    await append(b, 'x = 5'); //  = Enter key
    await b.waitUntil(() => existsSync(join(docs, 'One.md')) && readFileSync(join(docs, 'One.md'), 'utf8') === '# One\nx = 5', {
      timeoutMsg: `edit not written to the old place: ${files(docs)}`,
    });
    await type(b, '# Two');
    await b.waitUntil(() => existsSync(join(to, 'Two.md')), { timeoutMsg: `no Two.md in the new folder: ${files(to)}` });
    assert.deepEqual(files(docs), ['One.md', 'Welcome to Kalkül.md']);
  },
  async 'Cancel: nothing changes'(b, _file, env, docs) {
    const to = env.KALKUEL_PICK_FOLDER;
    await oneThenChange(b, docs, to);
    await b.pause(1500);
    await settingsShow(b, docs);
    assert.deepEqual(files(docs), ['One.md', 'Welcome to Kalkül.md']);
    assert.deepEqual(files(to), []);
    await closeSettings(b);
    await type(b, '# Two');
    await b.waitUntil(() => existsSync(join(docs, 'Two.md')), { timeoutMsg: `no Two.md in the old folder: ${files(docs)}` });
    assert.deepEqual(files(to), []);
  },
};
const ANSWERS = { 'Move: ': 'move', 'Move, ': 'move', 'Leave:': 'leave', 'Cancel:': 'cancel' };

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

// No app instance may outlive its test: the next launch would hand its file to the old one and exit.
function stopApps() {
  for (let i = 0; i < 50; i++) {
    spawnSync('pkill', ['-9', '-x', 'kalkuel-desktop']);
    if (spawnSync('pgrep', ['-x', 'kalkuel-desktop']).status !== 0) return;
    spawnSync('sleep', ['0.1']);
  }
}

/** A new WebDriver session: starts the app (with the environment of the running tauri-driver). */
const session = (file) =>
  remote({
    hostname: '127.0.0.1',
    port: 4444,
    logLevel: 'error',
    capabilities: { 'wdio:enforceWebDriverClassic': true, 'tauri:options': { application: app, args: file ? [file] : [] } },
  });

async function run(name, fn, file, extra = {}) {
  // clean data directory and documents folder per test: the app inherits them from tauri-driver
  const data = mkdtempSync(join(tmpdir(), 'kalkuel-e2e-'));
  const docs = join(data, 'Kalkül');
  const env = { ...process.env, XDG_DATA_HOME: data, XDG_CONFIG_HOME: data, XDG_CACHE_HOME: data, KALKUEL_DOCS_DIR: docs,
    // a fake Omarchy: never the real one of the machine that runs the tests
    KALKUEL_OMARCHY_DIR: join(data, 'omarchy'),
    KALKUEL_OMARCHY_SHARE: join(data, 'omarchy-share'),
    KALKUEL_OMARCHY_STATE: join(data, 'omarchy-state'),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, v.replace('$DATA', data)])),
  };
  const driver = spawn('tauri-driver', [], { stdio: 'inherit', env });
  let b;
  try {
    await driverReady(driver);
    b = await session(file);
    await fn(b, file, env, docs);
    console.log(`ok   ${name}`);
    return true;
  } catch (e) {
    console.log(`FAIL ${name}\n${e.stack ?? e}`);
    return false;
  } finally {
    await b?.deleteSession().catch(() => {});
    driver.kill();
    stopApps();
    // the app may still be writing while it shuts down
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  if (!(await run(name, fn))) failed++;
}
for (const [name, fn] of Object.entries(folderTests)) {
  const answer = Object.entries(ANSWERS).find(([p]) => name.startsWith(p))[1];
  const extra = { KALKUEL_PICK_FOLDER: join('$DATA', 'Dropbox', 'Kalkül'), KALKUEL_MOVE_ANSWER: answer };
  if (!(await run(name, fn, undefined, extra))) failed++;
}
for (const [name, fn] of Object.entries(fileTests)) {
  const dir = mkdtempSync(join(tmpdir(), 'kalkuel-file-'));
  const file = join(dir, 'launch.md');
  writeFileSync(file, '19.99 € * 3\n');
  if (!(await run(name, fn, file))) failed++;
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
