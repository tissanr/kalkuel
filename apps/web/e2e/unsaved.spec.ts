import { expect, test, type Page } from '@playwright/test';
import { openDoc } from './helpers';

/** Opens a document and types a line, so it has unsaved changes. */
async function dirtyDoc(page: Page) {
  await openDoc(page, 'a = 1');
  await page.locator('.cm-content').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' + 1');
  await expect(page.locator('#dirty')).toBeVisible();
}

const text = (page: Page) => page.locator('.cm-content').innerText();

/** Answers the next confirm() and returns what it asked. */
function answer(page: Page, ok: boolean) {
  const asked: string[] = [];
  page.once('dialog', (d) => {
    asked.push(d.message());
    return ok ? d.accept() : d.dismiss();
  });
  return asked;
}

const triggers: [string, (page: Page) => Promise<void>][] = [
  ['New', (page) => page.locator('#btn-new').click()],
  ['Example', (page) => page.locator('#btn-sample').click()],
  ['Open (Ctrl+O)', (page) => page.keyboard.press('Control+o')],
];

for (const [name, trigger] of triggers) {
  test(`${name}: unsaved changes are asked about, Cancel keeps the text`, async ({ page }) => {
    await dirtyDoc(page);
    const asked = answer(page, false);
    await trigger(page);
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toContain('unsaved');
    expect(await text(page)).toContain('a = 1 + 1');
  });
}

test('New: Don’t Save replaces the text', async ({ page }) => {
  await dirtyDoc(page);
  const asked = answer(page, true);
  await page.locator('#btn-new').click();
  await expect.poll(() => asked.length).toBe(1);
  await expect(page.locator('#filename')).toHaveText('Untitled.md');
  expect(await text(page)).not.toContain('a = 1');
  await expect(page.locator('#dirty')).toBeHidden();
});

test('Example: Don’t Save replaces the text', async ({ page }) => {
  await dirtyDoc(page);
  answer(page, true);
  await page.locator('#btn-sample').click();
  await expect(page.locator('#filename')).toHaveText('Example.md');
});

test('a clean document is not asked about', async ({ page }) => {
  await openDoc(page, 'a = 1');
  let asked = false;
  page.on('dialog', (d) => ((asked = true), d.dismiss()));
  await page.locator('#btn-new').click();
  await expect(page.locator('#filename')).toHaveText('Untitled.md');
  expect(asked).toBe(false);
});

test('an empty document is not asked about', async ({ page }) => {
  await dirtyDoc(page);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  let asked = false;
  page.on('dialog', (d) => ((asked = true), d.dismiss()));
  await page.locator('#btn-sample').click();
  await expect(page.locator('#filename')).toHaveText('Example.md');
  expect(asked).toBe(false);
});

test('the unsaved state survives a restart', async ({ page }) => {
  await dirtyDoc(page);
  await page.waitForTimeout(500); // the text is stored after a short delay
  await page.reload();
  await expect(page.locator('#dirty')).toBeVisible();
  const asked = answer(page, false);
  await page.locator('#btn-new').click();
  await expect.poll(() => asked.length).toBe(1);
  expect(await text(page)).toContain('a = 1 + 1');
});
