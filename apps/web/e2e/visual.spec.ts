// Screenshots of the main views.
// - Every run writes them to apps/web/shots/ – look at them after UI changes (AGENTS.md).
// - In CI (Linux) they are compared with e2e/__screenshots__/. Update those after an intended
//   change with the "Update screenshots" workflow (Actions → Run workflow on your branch).
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { newTab, openDoc } from './helpers';

const SAMPLE = readFileSync(new URL('../src/sample.md', import.meta.url), 'utf8');
const FENCES = '# Fences\n\nSome prose.\n\n```calc\nrent = 1250 €\nrent * 12\n```\n\nMore prose.\n';

test.use({ viewport: { width: 1100, height: 760 } });

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `shots/${name}.png`, animations: 'disabled', caret: 'hide' });
  await expect(page).toHaveScreenshot(`${name}.png`);
}

const LIGHT = { 'kalkuel:theme': 'light' };

test('sample, light', async ({ page }) => {
  await openDoc(page, SAMPLE, LIGHT);
  await shot(page, 'sample-light');
});

test('sample, dark', async ({ page }) => {
  await openDoc(page, SAMPLE, { 'kalkuel:theme': 'dark' });
  await shot(page, 'sample-dark');
});

test('sample, without Live Preview', async ({ page }) => {
  await openDoc(page, SAMPLE, { ...LIGHT, 'kalkuel:preview': 'off' });
  await shot(page, 'sample-no-preview');
});

// The desktop app on macOS adds this class (traffic lights inside the toolbar). Look at the image only.
test('desktop on macOS: toolbar leaves room for the traffic lights', async ({ page }) => {
  await openDoc(page, SAMPLE, LIGHT);
  await page.evaluate(() => document.documentElement.classList.add('desktop-mac'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'shots/desktop-mac.png', clip: { x: 0, y: 0, width: 1100, height: 120 }, animations: 'disabled', caret: 'hide' });
  expect(await page.locator('.bar').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('96px');
});

/** Three documents in three tabs, the middle one active. */
async function withTabs(page: Page, settings: Record<string, string>, count = 3) {
  await openDoc(page, '# Einkauf\nmilk = 2 €', settings);
  for (let i = 1; i < count; i++) {
    await newTab(page);
    await page.keyboard.type(i === 1 ? '# Reise nach Rom' : `# Notizen ${i}`);
    await expect(page.locator('.tab.active .tab-name')).toHaveText(i === 1 ? 'Reise nach Rom' : `Notizen ${i}`);
  }
  await page.keyboard.press('Control+2');
  await expect(page.locator('#filename')).toHaveText('Reise nach Rom.md');
  await page.locator('.cm-line').first().click();
}

test('tabs, light', async ({ page }) => {
  await withTabs(page, LIGHT);
  await shot(page, 'tabs-light');
});

test('tabs, dark', async ({ page }) => {
  await withTabs(page, { 'kalkuel:theme': 'dark' });
  await shot(page, 'tabs-dark');
});

test('tabs, many (the bar scrolls)', async ({ page }) => {
  await withTabs(page, LIGHT, 14);
  await shot(page, 'tabs-many');
});

// Look at the image only: the tab bar sits below the toolbar row that holds the traffic lights.
test('tabs, desktop on macOS', async ({ page }) => {
  await withTabs(page, LIGHT);
  await page.evaluate(() => document.documentElement.classList.add('desktop-mac'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'shots/tabs-desktop-mac.png', clip: { x: 0, y: 0, width: 1100, height: 160 }, animations: 'disabled', caret: 'hide' });
  expect(await page.locator('.bar').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('96px');
});

// The Open Recent menu, the tab context menu and a tab being renamed.
test('recent menu, light', async ({ page }) => {
  await withTabs(page, LIGHT);
  await page.locator('#btn-recent').click();
  await expect(page.getByRole('menuitem')).toHaveCount(3);
  await shot(page, 'recent-light');
  await page.keyboard.press('Escape');
});

test('tab context menu and rename, dark', async ({ page }) => {
  await withTabs(page, { 'kalkuel:theme': 'dark' });
  await page.locator('.tab', { hasText: 'Einkauf' }).click({ button: 'right' });
  await expect(page.getByRole('menuitem')).toHaveCount(3);
  await shot(page, 'tab-menu-dark');
  await page.keyboard.press('Escape');
  await page.locator('.tab.active .tab-name').dblclick();
  await expect(page.locator('.tab-rename')).toBeFocused();
  await shot(page, 'tab-rename-dark');
});

test('calc block, cursor outside and inside', async ({ page }) => {
  await openDoc(page, FENCES, LIGHT);
  await page.locator('.cm-line', { hasText: 'More prose' }).click();
  await shot(page, 'fences');
  await page.locator('.cm-line', { hasText: 'rent * 12' }).click();
  await shot(page, 'fences-editing');
});

// Colour themes and accent
const appearance = (o: object) => ({ 'kalkuel:appearance': JSON.stringify(o) });
for (const id of ['kalkuel', 'sepia', 'nord', 'solarized', 'contrast']) {
  for (const mode of ['light', 'dark']) {
    test(`theme ${id}, ${mode}`, async ({ page }) => {
      await openDoc(page, SAMPLE, appearance({ mode, theme: id }));
      await shot(page, `theme-${id}-${mode}`);
    });
  }
}

test('accent blue', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light', accent: '#2f6fdb' }));
  await shot(page, 'accent-blue');
});

// Omarchy themes
const OMARCHY_VIEWS: [string, string, string][] = [
  ['theme-tokyo-night', 'omarchy-tokyo-night', 'dark'],
  ['theme-gruvbox', 'omarchy-gruvbox', 'dark'],
  ['theme-catppuccin-light', 'omarchy-catppuccin', 'light'],
  ['theme-catppuccin-dark', 'omarchy-catppuccin', 'dark'],
  ['theme-white', 'omarchy-white', 'light'],
];
for (const [name, theme, mode] of OMARCHY_VIEWS) {
  test(name, async ({ page }) => {
    await openDoc(page, SAMPLE, appearance({ mode, theme }));
    await shot(page, name);
  });
}

test('appearance popover omarchy', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'dark', theme: 'omarchy-tokyo-night' }));
  await page.locator('#btn-theme').click();
  await expect(page.locator('#appearance')).toBeVisible();
  await shot(page, 'appearance-popover-omarchy');
});

// Settings page
const SETTINGS_VIEWS: [string, string, { width: number; height: number }][] = [
  ['settings-light', 'light', { width: 1100, height: 760 }],
  ['settings-dark', 'dark', { width: 1100, height: 760 }],
  ['settings-narrow', 'light', { width: 390, height: 760 }],
];
for (const [name, mode, size] of SETTINGS_VIEWS) {
  test(name, async ({ page }) => {
    await page.setViewportSize(size);
    await openDoc(page, SAMPLE, appearance({ mode }));
    await page.keyboard.press('Control+,');
    await expect(page.locator('#settings')).toBeVisible();
    await shot(page, name);
  });
}

// Documents section of the settings page. The desktop one runs on a stand-in for the app's Rust
// commands (only what the page calls at start), with a long folder path.
const LONG_FOLDER = '/Users/someone/Library/Mobile Documents/com~apple~CloudDocs/Shared with the family/Haushalt und Finanzen/Kalkül';
async function fakeDesktop(page: Page, folder: string) {
  await page.addInitScript((folder) => {
    const texts = new Map<string, string>();
    const doc = (id: string) => ({ id, name: id.split('/').pop(), external: false, modified: 1 });
    const answers: Record<string, (a: Record<string, string>) => unknown> = {
      docs_create: (a) => {
        const id = `${folder}/Notes ${texts.size + 1}.md`;
        texts.set(id, a.text);
        return doc(id);
      },
      docs_read: (a) => texts.get(a.id) ?? '',
      docs_write: (a) => (texts.set(a.id, a.text), doc(a.id)),
      docs_list: () => [...texts.keys()].map(doc),
      docs_stat: (a) => (texts.has(a.id) ? doc(a.id) : null),
      docs_reopen: (a) => (texts.has(a.id) ? doc(a.id) : null),
      docs_state: () => ({}),
      themes_list: () => [],
      omarchy_themes: () => ({ present: false, active: null }),
      docs_folder_path: () => folder,
    };
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, a: Record<string, string> = {}) => answers[cmd]?.(a) ?? null,
    };
  }, folder);
}

for (const [name, desktop] of [
  ['settings-documents-desktop', true],
  ['settings-documents-browser', false],
] as const) {
  test(name, async ({ page }) => {
    if (desktop) await fakeDesktop(page, LONG_FOLDER);
    // toolbar fixed to Always: the desktop app would start in Reveal
    await openDoc(page, '# Notes\n1 + 1', appearance({ mode: 'light', toolbar: 'always' }));
    await page.keyboard.press('Control+,');
    if (desktop) await expect(page.locator('.st-path')).toHaveText(LONG_FOLDER);
    await page.locator('#settings h2', { hasText: 'Documents' }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await shot(page, name);
  });
}

// Toolbar modes (look at the images: reveal hidden and off have the tab bar at the top)
test('toolbar-reveal-hidden', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light', toolbar: 'reveal' }));
  await shot(page, 'toolbar-reveal-hidden');
});

test('toolbar-reveal-shown', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light', toolbar: 'reveal' }));
  await page.mouse.move(500, 300);
  await page.mouse.move(510, 310);
  await expect(page.locator('.bar > .actions')).toBeVisible();
  await page.waitForTimeout(300); // the fade
  await page.mouse.move(520, 320);
  await shot(page, 'toolbar-reveal-shown');
});

test('toolbar-off', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light', toolbar: 'off' }));
  await shot(page, 'toolbar-off');
});

// Look at the image only: the macOS window still needs a look on a Mac.
test('toolbar-off-desktop-mac', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light', toolbar: 'off' }));
  await page.evaluate(() => document.documentElement.classList.add('desktop-mac'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'shots/toolbar-off-desktop-mac.png', animations: 'disabled', caret: 'hide' });
  expect(await page.locator('.tabbar').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('80px');
});

// Type
const TYPES: Record<string, object> = {
  'type-serif': { font: 'serif' },
  'type-mono': { font: 'mono' },
  'type-24-relaxed': { size: 24, spacing: 'relaxed' },
  'type-12-compact': { size: 12, spacing: 'compact' },
};
for (const [name, o] of Object.entries(TYPES)) {
  test(name, async ({ page }) => {
    await openDoc(page, SAMPLE, appearance({ mode: 'light', ...o }));
    await shot(page, name);
  });
}

// Own themes
const OWN = {
  name: 'Ocean',
  light: { bg: '#eef6fb', panel: '#f9fcfe', text: '#17324a', accent: '#0b6fa4', 'accent-soft': '#d3e8f4', result: '#0a5d8a', 'result-bg': '#dcecf7' },
  dark: { bg: '#0d1b28', panel: '#122536', text: '#cfe3f3', accent: '#5ab4e8', 'accent-soft': '#173a52', result: '#7cc6f0', 'result-bg': '#143348' },
};
const importOwn = async (page: Page, name: string, content: unknown) => {
  if (!(await page.locator('#appearance').count())) await page.locator('#btn-theme').click();
  await page.locator('#ap-import').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) });
};

test('theme custom', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light' }));
  await importOwn(page, 'ocean.json', OWN);
  await expect(page.locator('[data-theme-id="ocean"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#appearance')).toHaveCount(0);
  await shot(page, 'theme-custom');
});

test('appearance popover custom', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light' }));
  await importOwn(page, 'ocean.json', OWN);
  await expect(page.locator('[data-theme-id="ocean"]')).toHaveAttribute('aria-pressed', 'true'); // the first import is done
  await importOwn(page, 'broken.json', { name: 'Broken', light: { bg: 'url(x)' } });
  await expect(page.locator('.ap-bad')).toBeVisible();
  await shot(page, 'appearance-popover-custom');
});

// Minimap
test('minimap, light', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light' }));
  await shot(page, 'minimap-light');
});

test('minimap, dark', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'dark' }));
  await shot(page, 'minimap-dark');
});

// Look at the image only: the macOS window still needs a look on a Mac.
test('minimap, desktop on macOS', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light' }));
  await page.evaluate(() => document.documentElement.classList.add('desktop-mac'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'shots/minimap-desktop-mac.png', animations: 'disabled', caret: 'hide' });
  await expect(page.locator('#minimap')).toBeVisible();
});

test('appearance popover', async ({ page }) => {
  await openDoc(page, SAMPLE, appearance({ mode: 'light', theme: 'nord' }));
  await page.locator('#btn-theme').click();
  await expect(page.locator('#appearance')).toBeVisible();
  await shot(page, 'appearance-popover');
});

// Command palette
for (const [name, mode, q] of [
  ['palette-light', 'light', ''],
  ['palette-dark', 'dark', ''],
  ['palette-filtered', 'light', 'theme'],
] as const) {
  test(name, async ({ page }) => {
    await openDoc(page, SAMPLE, appearance({ mode }));
    await page.keyboard.press('Control+k');
    if (q) await page.keyboard.type(q);
    await expect(page.locator('#palette')).toBeVisible();
    await shot(page, name);
  });
}
