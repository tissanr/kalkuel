// Omarchy themes: built in, mode follows the theme, colors.toml import.
import { expect, test, type Page } from '@playwright/test';
import { openDoc } from './helpers';

const settings = (o: object) => ({ 'kalkuel:appearance': JSON.stringify(o) });
const bg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const mode = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const pick = async (page: Page, id: string) => {
  if (!(await page.locator('#appearance').count())) await page.locator('#btn-theme').click();
  await page.locator(`[data-theme-id="${id}"]`).click();
};
const toml = (name: string, text: string) => ({ name, mimeType: 'application/toml', buffer: Buffer.from(text) });
const importToml = async (page: Page, f: ReturnType<typeof toml>) => {
  if (!(await page.locator('#appearance').count())) await page.locator('#btn-theme').click();
  await page.locator('#ap-import').setInputFiles(f);
};

test('the popover groups the themes and tags the Omarchy ones', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  await page.locator('#btn-theme').click();
  await expect(page.locator('.ap-group')).toHaveText(['Kalkül', 'Omarchy']);
  await expect(page.locator('[data-theme-id^="omarchy-"]')).toHaveCount(23); // 24 themes, one pair
  await expect(page.locator('[data-theme-id="omarchy-tokyo-night"] .ap-tag')).toHaveText('dark');
  await expect(page.locator('[data-theme-id="omarchy-white"] .ap-tag')).toHaveText('light');
  await expect(page.locator('[data-theme-id="omarchy-catppuccin"]')).toContainText('Catppuccin');
  await expect(page.locator('[data-theme-id="omarchy-catppuccin-latte"]')).toHaveCount(0);
});

test('a dark-only theme sets mode Dark, a light-only one Light', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  await pick(page, 'omarchy-tokyo-night');
  expect(await mode(page)).toBe('dark');
  await expect(page.locator('[data-mode="dark"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.ap-hint')).toContainText('dark only');
  await pick(page, 'omarchy-white');
  expect(await mode(page)).toBe('light');
  await expect(page.locator('[data-mode="light"]')).toHaveAttribute('aria-pressed', 'true');
  // another mode goes back to the default theme
  await pick(page, 'omarchy-tokyo-night');
  await page.locator('[data-mode="light"]').click();
  await expect(page.locator('[data-theme-id="kalkuel"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await mode(page)).toBe('light');
  await expect(page.locator('.ap-hint')).toHaveCount(0);
});

test('Auto with Catppuccin follows the system scheme', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'auto', theme: 'omarchy-catppuccin' }));
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => bg(page)).toBe('rgb(239, 241, 245)'); // Latte #eff1f5
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => bg(page)).not.toBe('rgb(239, 241, 245)');
  expect(await mode(page)).toBeUndefined();
});

test('selected text stays visible with an Omarchy theme, on the current line and in a code block', async ({ page }) => {
  const doc = ['some text', '', '```calc', 'a = 2', '```'].join('\n');
  await openDoc(page, doc, settings({ mode: 'dark', theme: 'omarchy-tokyo-night' }));
  const alpha = (selector: string) =>
    page.locator(selector).first().evaluate((el) => {
      const m = /rgba?\(([^)]*)\)/.exec(getComputedStyle(el).backgroundColor);
      const parts = m ? m[1].split(/[\s,/]+/).filter(Boolean) : [];
      return parts.length === 4 ? Number(parts[3]) : 1;
    });
  await page.locator('.cm-content > .cm-line').first().click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await expect(page.locator('.cm-selectionBackground').first()).toBeVisible();
  // the selection is drawn behind the lines; their backgrounds must let it through
  expect(await alpha('.cm-activeLine')).toBeLessThan(1);
  expect(await alpha('.cm-md-codeblock')).toBeLessThan(1);
});

test('a theme and its mode survive a reload', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  await pick(page, 'omarchy-gruvbox');
  const before = await bg(page);
  await page.reload();
  expect(await bg(page)).toBe(before);
  expect(await mode(page)).toBe('dark');
});

const GOOD = [
  'accent = "#3d7bff"',
  '# a comment',
  '',
  'background = "#102030"',
  'foreground = "#d0e0f0"',
  'green = "#40c080" # trailing comment',
  'unknown_key = "anything"',
].join('\n');

test('a valid colors.toml (new key set) is imported and applies', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  await importToml(page, toml('ocean.toml', GOOD));
  await expect(page.locator('[data-theme-id="ocean"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await bg(page)).toBe('rgb(16, 32, 48)');
  expect(await mode(page)).toBe('dark'); // from the background's lightness
});

test('a valid colors.toml (old key set, mode = "light") is imported', async ({ page }) => {
  const old = ['background = "#fafafa"', 'foreground = "#202020"', 'color1 = "#c00000"', 'color2 = "#007000"', 'mode = "light"'].join('\n');
  await openDoc(page, '1 + 1', settings({ mode: 'dark' }));
  await importToml(page, toml('paper.toml', old));
  await expect(page.locator('[data-theme-id="paper"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await bg(page)).toBe('rgb(250, 250, 250)');
  expect(await mode(page)).toBe('light');
});

const BAD: [string, string, string][] = [
  ['zzz.toml', 'background = "#zzz"\nforeground = "#ffffff"', 'not a #rrggbb colour'],
  ['url.toml', 'background = "url(http://x/y.png)"\nforeground = "#ffffff"', 'not a #rrggbb colour'],
  ['nobg.toml', 'foreground = "#ffffff"', 'needs "background"'],
  ['broken.toml', 'background = "#000000"\nthis is not toml', 'line 2'],
  ['section.toml', '[colors]\nbackground = "#000000"', 'line 1'],
];
for (const [name, text, why] of BAD) {
  test(`an invalid colors.toml is rejected: ${name}`, async ({ page }) => {
    await openDoc(page, '1 + 1', settings({ mode: 'light' }));
    const before = await bg(page);
    await importToml(page, toml(name, text));
    await expect(page.locator('.ap-bad')).toContainText(name);
    await expect(page.locator('.ap-bad')).toContainText(why);
    await expect(page.locator('.ap-own')).toHaveCount(0);
    await expect(page.locator('[data-theme-id="kalkuel"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await bg(page)).toBe(before);
  });
}
