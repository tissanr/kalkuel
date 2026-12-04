// Own themes in the browser: import into IndexedDB, strict check of every file.
import { expect, test, type Page } from '@playwright/test';
import { openDoc } from './helpers';

const settings = (o: object) => ({ 'kalkuel:appearance': JSON.stringify(o) });
const THEME = { name: 'Mine', light: { bg: '#fdf6e3', text: '#586e75' }, dark: { bg: '#101820', text: '#e0e8f0' } };
const file = (name: string, content: unknown) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)),
});
const importTheme = async (page: Page, f: ReturnType<typeof file>) => {
  if (!(await page.locator('#appearance').count())) await page.locator('#btn-theme').click();
  await page.locator('#ap-import').setInputFiles(f);
};
const bg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('an imported theme is listed, applies and is kept', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  await importTheme(page, file('mine.json', THEME));
  await expect(page.locator('[data-theme-id="mine"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-theme-id="mine"]')).toContainText('Mine');
  await expect.poll(() => bg(page)).toBe('rgb(253, 246, 227)');
  // tokens the file leaves out keep the default
  const border = () => page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--border'));
  expect(await border()).toContain('#e3dfd4');
  await page.reload();
  await expect.poll(() => bg(page)).toBe('rgb(253, 246, 227)');
  await page.locator('#btn-theme').click();
  await page.locator('[data-mode="dark"]').click();
  await expect.poll(() => bg(page)).toBe('rgb(16, 24, 32)');
});

const BAD: [string, string | object, string][] = [
  ['unknown-token.json', { name: 'X', light: { sidebar: '#fff' } }, 'unknown token'],
  ['url.json', { name: 'X', light: { bg: 'url(http://example.com/x.png)' } }, 'not a valid colour'],
  ['var.json', { name: 'X', light: { bg: 'var(--text)' } }, 'not a valid colour'],
  ['semicolon.json', { name: 'X', light: { bg: 'red; }' } }, 'not a valid colour'],
  ['braces.json', { name: 'X', light: { bg: 'red}body{color:red' } }, 'not a valid colour'],
  ['not-a-colour.json', { name: 'X', dark: { bg: 'banana' } }, 'not a valid colour'],
  ['broken.json', '{ "name": ', 'not valid JSON'],
  ['big.json', { name: 'X', light: { bg: '#fff' }, pad: 'x'.repeat(70000) }, 'larger than 64 KB'],
];
for (const [name, content, why] of BAD) {
  test(`an invalid theme file is rejected: ${name}`, async ({ page }) => {
    await openDoc(page, '1 + 1', settings({ mode: 'light' }));
    const before = await bg(page);
    await importTheme(page, file(name, content));
    await expect(page.locator('.ap-bad')).toContainText(name);
    await expect(page.locator('.ap-bad')).toContainText(why);
    await expect(page.locator('.ap-own')).toHaveCount(0);
    await expect(page.locator('[data-theme-id="kalkuel"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await bg(page)).toBe(before);
  });
}

test('removing the active imported theme falls back to the default', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  await importTheme(page, file('mine.json', THEME));
  await expect(page.locator('[data-theme-id="mine"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-remove="mine"]').click();
  await expect(page.locator('[data-theme-id="mine"]')).toHaveCount(0);
  await expect(page.locator('[data-theme-id="kalkuel"]')).toHaveAttribute('aria-pressed', 'true');
  const saved = await page.evaluate(() => localStorage.getItem('kalkuel:appearance'));
  expect(JSON.parse(saved!).theme).toBe('kalkuel');
  await page.reload();
  await page.locator('#btn-theme').click();
  await expect(page.locator('[data-theme-id="mine"]')).toHaveCount(0);
});
