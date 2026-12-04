// Documents live in the store (IndexedDB in the browser) and save themselves.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { openDoc, storedDocs } from './helpers';

const SAMPLE = readFileSync(new URL('../src/sample.md', import.meta.url), 'utf8');
/** The text in the editor, without results and placeholder. */
const text = (page: Page) =>
  page.locator('.cm-line').evaluateAll((lines) =>
    lines
      .map((l) => {
        const c = l.cloneNode(true) as HTMLElement;
        c.querySelectorAll('.cm-calc-result, .cm-placeholder').forEach((w) => w.remove());
        return c.textContent;
      })
      .join('\n'),
  );
const names = async (page: Page) => (await storedDocs(page)).map((d) => d.name).sort();

/** Types `s` at the end of the document. */
async function typeAtEnd(page: Page, s: string) {
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(s);
}

test('typing saves by itself and the text survives a reload', async ({ page }) => {
  await openDoc(page, 'a = 1');
  await typeAtEnd(page, ' + 1');
  await expect.poll(async () => (await storedDocs(page)).map((d) => d.text)).toEqual(['a = 1 + 1']);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-ready', '');
  expect(await text(page)).toBe('a = 1 + 1');
});

test('New keeps the old document and shows an empty one', async ({ page }) => {
  await openDoc(page, '# Einkauf\nmilk = 2 €');
  let asked = false;
  page.on('dialog', (d) => ((asked = true), d.dismiss()));
  await page.locator('#btn-new').click();
  await expect(page.locator('#filename')).toHaveText('Untitled.md');
  expect(await text(page)).toBe('');
  expect(await names(page)).toEqual(['Einkauf.md', 'Untitled.md']);
  expect(asked).toBe(false);
});

test('edits are saved before New shows another document', async ({ page }) => {
  await openDoc(page, '# Einkauf');
  await typeAtEnd(page, '\nbread = 3 €');
  await page.locator('#btn-new').click(); // right away, before the autosave delay
  await expect(page.locator('#filename')).toHaveText('Untitled.md');
  const einkauf = (await storedDocs(page)).find((d) => d.name === 'Einkauf.md');
  expect(einkauf?.text).toBe('# Einkauf\nbread = 3 €');
});

test('Example creates a new document with the example text', async ({ page }) => {
  await openDoc(page, 'x = 1');
  await page.locator('#btn-sample').click();
  await expect(page.locator('#filename')).toHaveText('Welcome to Kalkül.md');
  expect(await names(page)).toEqual(['Welcome to Kalkül.md', 'x = 1.md']);
  expect((await storedDocs(page)).find((d) => d.name === 'Welcome to Kalkül.md')?.text).toBe(SAMPLE);
});

test('the file name follows the first heading', async ({ page }) => {
  await openDoc(page, 'x = 1');
  await page.locator('#btn-new').click();
  await expect(page.locator('#filename')).toHaveText('Untitled.md');
  await page.keyboard.type('# Reise: Rom\n100 €');
  await expect(page.locator('#filename')).toHaveText('Reise Rom.md');
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('End');
  await page.keyboard.type(' 2027');
  await expect(page.locator('#filename')).toHaveText('Reise Rom 2027.md');
  await expect(page).toHaveTitle('Reise Rom 2027.md – Kalkül');
  expect(await names(page)).toEqual(['Reise Rom 2027.md', 'x = 1.md']);
});

test('the same heading twice gets a number', async ({ page }) => {
  await openDoc(page, '# Plan');
  await page.locator('#btn-new').click();
  await expect(page.locator('#filename')).toHaveText('Untitled.md');
  await page.keyboard.type('# Plan');
  await expect(page.locator('#filename')).toHaveText('Plan 2.md');
});

test('Ctrl+S saves right away', async ({ page }) => {
  await openDoc(page, 'a = 1');
  await typeAtEnd(page, '\nb = 2');
  await page.keyboard.press('Control+s');
  // well before the autosave delay
  await expect.poll(async () => (await storedDocs(page))[0]?.text, { timeout: 400 }).toBe('a = 1\nb = 2');
});

test('the document from before the workspace is migrated', async ({ page }) => {
  await openDoc(page, '# Haushalt\nrent = 1250 €', { 'kalkuel:name': 'old.md', 'kalkuel:dirty': '1' });
  await expect(page.locator('#filename')).toHaveText('Haushalt.md');
  expect(await storedDocs(page)).toMatchObject([{ name: 'Haushalt.md', text: '# Haushalt\nrent = 1250 €' }]);
  const keys = await page.evaluate(() => ['kalkuel:doc', 'kalkuel:name', 'kalkuel:dirty'].map((k) => localStorage.getItem(k)));
  expect(keys).toEqual([null, null, null]);
  // only once: a reload does not create it again
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-ready', '');
  expect(await names(page)).toEqual(['Haushalt.md']);
});

test('an empty document or the unchanged example is not migrated', async ({ page }) => {
  await openDoc(page, SAMPLE);
  // the store was empty: the example is shown, as one document only
  expect(await names(page)).toEqual(['Welcome to Kalkül.md']);
  expect(await page.evaluate(() => localStorage.getItem('kalkuel:doc'))).toBeNull();
});

test('nothing of the unsaved-changes dialog is left', async ({ page }) => {
  await openDoc(page, 'a = 1');
  await typeAtEnd(page, ' + 1');
  await expect(page.locator('#dirty')).toHaveCount(0);
  await expect(page).toHaveTitle('a = 1 + 1.md – Kalkül'); // renamed by the autosave, no •
});
