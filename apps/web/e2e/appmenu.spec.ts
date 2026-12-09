// The ☰ menu: the desktop app on Linux/Windows has no native menu bar, the toolbar has this menu instead.
import { expect, test, type Page } from '@playwright/test';
import { openDoc } from './helpers';

test.use({ viewport: { width: 1100, height: 700 } });

// the toolbar shown, to reach its ☰ (the desktop app starts in Reveal)
const LIGHT = { 'kalkuel:appearance': JSON.stringify({ mode: 'light', toolbar: 'always' }) };

/** Pretend to be the desktop app on `platform`; Rust commands are answered in memory and recorded in `__calls`. */
async function fakeDesktop(page: Page, platform: string) {
  await page.addInitScript((platform) => {
    Object.defineProperty(navigator, 'platform', { get: () => platform });
    const texts = new Map<string, string>();
    const calls: string[] = [];
    const doc = (id: string) => ({ id, name: id.split('/').pop(), external: false, modified: 1 });
    const answers: Record<string, (a: Record<string, string>) => unknown> = {
      docs_create: (a) => {
        const id = `/home/me/Documents/Kalkül/Notes ${texts.size + 1}.md`;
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
    };
    const w = window as unknown as Record<string, unknown>;
    w.__calls = calls;
    w.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, a: Record<string, string> = {}) => {
        calls.push(cmd);
        return answers[cmd]?.(a) ?? null;
      },
    };
  }, platform);
}

const calls = (page: Page) => page.evaluate(() => (window as unknown as { __calls: string[] }).__calls);
const menuButton = (page: Page) => page.locator('#btn-menu');

test('browser: no ☰ menu', async ({ page }) => {
  await openDoc(page, '1 + 1', LIGHT);
  await expect(menuButton(page)).toBeHidden();
});

test('desktop on macOS: no ☰ menu (the native menu bar has it all)', async ({ page }) => {
  await fakeDesktop(page, 'MacIntel');
  await openDoc(page, '1 + 1', LIGHT);
  await expect(menuButton(page)).toBeHidden();
});

test('desktop on Linux: ☰ opens the app menu at the right edge, inside the window', async ({ page }) => {
  await fakeDesktop(page, 'Linux x86_64');
  await openDoc(page, '1 + 1', LIGHT);
  await expect(menuButton(page)).toBeVisible();
  await menuButton(page).click();
  const items = page.getByRole('menuitem');
  await expect(items).toHaveText([
    /^New Tab/,
    /^Open…/,
    'Open Recent…',
    /^Save/,
    /^Save as…/,
    /^Reopen Closed Tab/,
    'Choose Documents Folder…',
    /^Command Palette…/,
    'Appearance…',
    /^Settings…/,
    /^Quit/,
  ]);
  await expect(page.locator('.menu kbd').first()).toHaveText('Ctrl+T');
  await expect(page.locator('.menu hr')).toHaveCount(3);
  const box = (await page.locator('.menu').boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(1100);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'shots/appmenu-linux.png', clip: { x: 600, y: 0, width: 500, height: 420 }, animations: 'disabled', caret: 'hide' });
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu')).toHaveCount(0);
});

test('desktop on Linux: menu items run their commands', async ({ page }) => {
  await fakeDesktop(page, 'Linux x86_64');
  await openDoc(page, '1 + 1', LIGHT);
  await menuButton(page).click();
  await page.getByRole('menuitem', { name: /^Settings…/ }).click();
  await expect(page.locator('#settings')).toBeVisible();
  await page.keyboard.press('Escape');
  await menuButton(page).click();
  await page.getByRole('menuitem', { name: 'Open Recent…' }).click();
  await expect(page.getByRole('menuitem')).toHaveCount(1); // the one document
});

test('desktop on Linux: Quit and Ctrl+Q save and end the app; no native menu is set', async ({ page }) => {
  await fakeDesktop(page, 'Linux x86_64');
  await openDoc(page, '1 + 1', LIGHT);
  await menuButton(page).click();
  await page.getByRole('menuitem', { name: /^Quit/ }).click();
  await expect.poll(() => calls(page)).toContain('exit_app');
  await page.evaluate(() => ((window as unknown as { __calls: string[] }).__calls.length = 0));
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+q');
  await expect.poll(() => calls(page)).toContain('exit_app');
  expect(await calls(page)).not.toContain('set_recent_menu');
});

const OFF = { 'kalkuel:appearance': JSON.stringify({ mode: 'light', toolbar: 'off' }) };

test('toolbar off, browser: no ☰ in the tab bar', async ({ page }) => {
  await openDoc(page, '1 + 1', OFF);
  await expect(page.locator('#tab-menu')).toBeHidden();
});

test('toolbar off, desktop on macOS: no ☰ in the tab bar', async ({ page }) => {
  await fakeDesktop(page, 'MacIntel');
  await openDoc(page, '1 + 1', OFF);
  await expect(page.locator('#tab-menu')).toBeHidden();
});

test('toolbar off, desktop on Linux: ☰ stays reachable at the right end of the tab bar', async ({ page }) => {
  await fakeDesktop(page, 'Linux x86_64');
  await openDoc(page, '1 + 1', OFF);
  await expect(page.locator('.bar')).toBeHidden();
  const tabMenu = page.locator('#tab-menu');
  await expect(tabMenu).toBeVisible();
  const box = (await tabMenu.boundingBox())!;
  expect(box.x + box.width).toBeGreaterThan(1100 - 50); // at the right edge
  expect(box.y).toBeLessThan(10); // the tab bar is at the top
  await tabMenu.click();
  await expect(page.getByRole('menuitem', { name: /^Quit/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'shots/appmenu-toolbar-off.png', clip: { x: 600, y: 0, width: 500, height: 420 }, animations: 'disabled', caret: 'hide' });
  await page.getByRole('menuitem', { name: /^Settings…/ }).click();
  await expect(page.locator('#settings')).toBeVisible();
  await page.keyboard.press('Escape');
  // ⌘⇧B / Ctrl+⇧B brings the toolbar with its own ☰: then only that one is shown
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+Shift+B');
  await expect(menuButton(page)).toBeVisible();
  await expect(tabMenu).toBeHidden();
});

test('the desktop app starts with the toolbar in Reveal, the browser with Always', async ({ page, browser }) => {
  await fakeDesktop(page, 'Linux x86_64');
  await openDoc(page, '1 + 1');
  await expect(page.locator('body')).toHaveAttribute('data-toolbar', 'reveal');
  const other = await browser.newPage();
  await openDoc(other, '1 + 1');
  await expect(other.locator('body')).toHaveAttribute('data-toolbar', 'always');
  await other.close();
});
