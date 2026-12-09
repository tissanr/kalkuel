// Tabs: one per open document, each with its own editor state; they come back after a restart.
import { expect, test, type Page } from '@playwright/test';
import { newTab, openDoc, storedDocs } from './helpers';

const tabNames = (page: Page) => page.locator('.tab-name').allTextContents();
const text = (page: Page) => page.locator('.cm-content').evaluate((el) => el.textContent ?? '');

/** Types `s` at the end of the document. */
async function typeAtEnd(page: Page, s: string) {
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(s);
}

/** A second document "Two" in a second tab. */
async function twoTabs(page: Page) {
  await openDoc(page, '# One\na = 1');
  await page.locator('#tab-new').click();
  await expect(page.locator('.cm-placeholder')).toBeVisible();
  await page.keyboard.type('# Two');
  await expect(page.locator('#filename')).toHaveText('Two.md');
}

test('one tab per document, named without .md, active one highlighted', async ({ page }) => {
  await twoTabs(page);
  expect(await tabNames(page)).toEqual(['One', 'Two']);
  await expect(page.locator('.tab.active .tab-name')).toHaveText('Two');
});

test('+ and Ctrl+T open a new document in a new tab', async ({ page }) => {
  await openDoc(page, '# One');
  await page.locator('#tab-new').click();
  await expect(page.locator('.tab')).toHaveCount(2);
  await page.keyboard.press('Control+t');
  await expect(page.locator('.tab')).toHaveCount(3);
  await expect(page.locator('.tab.active .tab-name')).toHaveText('Untitled 2');
});

test('close with ×, middle click and Ctrl+W; the last tab leaves a new empty one', async ({ page }) => {
  await twoTabs(page);
  await page.locator('.tab', { hasText: 'Two' }).locator('.tab-close').click();
  expect(await tabNames(page)).toEqual(['One']);
  await expect(page.locator('#filename')).toHaveText('One.md');
  await page.keyboard.press('Control+t');
  await expect(page.locator('.tab')).toHaveCount(2);
  await page.locator('.tab', { hasText: 'One' }).click({ button: 'middle' });
  await expect(page.locator('.tab')).toHaveCount(1);
  await page.keyboard.press('Control+w'); // the empty document: deleted, and a new one takes its place
  await expect(page.locator('.tab')).toHaveCount(1);
  await expect(page.locator('#filename')).toHaveText('Untitled.md');
  // (the old tab's name is still shown while the new document is being created: wait for the store)
  await expect
    .poll(async () => (await storedDocs(page)).map((d) => d.name).sort())
    .toEqual(['One.md', 'Two.md', 'Untitled.md']);
});

test('a document that was never written to is deleted when its tab closes', async ({ page }) => {
  await openDoc(page, '# One');
  await page.locator('#tab-new').click();
  await expect(page.locator('.tab')).toHaveCount(2);
  await page.keyboard.press('Control+w');
  await expect(page.locator('.tab')).toHaveCount(1);
  expect((await storedDocs(page)).map((d) => d.name)).toEqual(['One.md']);
});

test('switch with a click, Ctrl+Tab, Ctrl+Shift+Tab and Ctrl+1…9', async ({ page }) => {
  await twoTabs(page);
  await page.locator('.tab', { hasText: 'One' }).click();
  await expect(page.locator('#filename')).toHaveText('One.md');
  await page.keyboard.press('Control+Tab');
  await expect(page.locator('#filename')).toHaveText('Two.md');
  await page.keyboard.press('Control+Shift+Tab');
  await expect(page.locator('#filename')).toHaveText('One.md');
  await page.keyboard.press('Control+2');
  await expect(page.locator('#filename')).toHaveText('Two.md');
  await page.keyboard.press('Control+1');
  await expect(page.locator('#filename')).toHaveText('One.md');
  await expect(page).toHaveTitle('One.md – Kalkül');
});

test('Ctrl+Shift+T reopens the last closed tab', async ({ page }) => {
  await twoTabs(page);
  await page.keyboard.press('Control+w');
  expect(await tabNames(page)).toEqual(['One']);
  await page.keyboard.press('Control+Shift+t');
  await expect(page.locator('#filename')).toHaveText('Two.md');
  expect(await tabNames(page)).toEqual(['One', 'Two']);
});

test('Example opens a new tab', async ({ page }) => {
  await openDoc(page, '# One');
  await page.locator('#btn-sample').click();
  await expect(page.locator('#filename')).toHaveText('Welcome to Kalkül.md');
  expect(await tabNames(page)).toEqual(['One', 'Welcome to Kalkül']);
});

test('each tab keeps its own undo history and cursor', async ({ page }) => {
  await openDoc(page, '# One');
  await typeAtEnd(page, '\nx = 1');
  await newTab(page);
  await page.keyboard.type('# Two');
  await expect(page.locator('#filename')).toHaveText('Two.md');
  await page.keyboard.press('Control+1');
  await expect(page.locator('#filename')).toHaveText('One.md');
  await page.keyboard.press('Control+z'); // undoes in One only
  await expect.poll(() => text(page)).not.toContain('x = 1');
  await page.keyboard.press('Control+2');
  await expect(page.locator('#filename')).toHaveText('Two.md');
  expect(await text(page)).toContain('# Two');
});

test('tabs and the active tab come back after a restart', async ({ page }) => {
  await twoTabs(page);
  await page.locator('.tab', { hasText: 'One' }).click();
  await expect(page.locator('#filename')).toHaveText('One.md');
  await expect(page.locator('.cm-content')).toBeFocused(); // the switch is complete, the state saved
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-ready', '');
  expect(await tabNames(page)).toEqual(['One', 'Two']);
  await expect(page.locator('#filename')).toHaveText('One.md');
});

test('many tabs: the bar scrolls and keeps the active tab visible', async ({ page }) => {
  await openDoc(page, '# One');
  for (let i = 0; i < 14; i++) {
    await newTab(page);
    await page.keyboard.type(`# Document number ${i}`);
    await expect(page.locator('.tab.active .tab-name')).toHaveText(`Document number ${i}`);
  }
  const overflows = await page.locator('#tabs').evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(overflows).toBe(true);
  await expect(page.locator('.tab.active')).toBeInViewport();
});
