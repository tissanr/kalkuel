// Rename, trash, Open Recent and files from elsewhere in the browser.
import { expect, test } from '@playwright/test';
import { newTab, openDoc, storedDocs } from './helpers';

const names = (page: import('@playwright/test').Page) => page.locator('.tab-name').allTextContents();

test('double-click on a tab name renames the document; Enter applies, Escape cancels', async ({ page }) => {
  await openDoc(page, '# One\na = 1');
  await page.locator('.tab-name', { hasText: 'One' }).dblclick();
  await page.locator('.tab-rename').fill('Budget');
  await page.keyboard.press('Enter');
  await expect(page.locator('#filename')).toHaveText('Budget.md');
  expect(await names(page)).toEqual(['Budget']);
  expect((await storedDocs(page)).map((d) => d.name)).toEqual(['Budget.md']);

  await page.locator('.tab-name').dblclick();
  await page.locator('.tab-rename').fill('Other');
  await page.keyboard.press('Escape');
  expect(await names(page)).toEqual(['Budget']);
  await expect(page.locator('.tab-rename')).toHaveCount(0);
});

test('a name set by hand stops automatic renaming', async ({ page }) => {
  await openDoc(page, '# One');
  await page.locator('.tab', { hasText: 'One' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.locator('.tab-rename').fill('Mine');
  await page.keyboard.press('Enter');
  await expect(page.locator('#filename')).toHaveText('Mine.md');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' changed');
  await expect.poll(async () => (await storedDocs(page))[0].text).toContain('changed');
  await expect(page.locator('#filename')).toHaveText('Mine.md');
});

test('Move to Trash asks, then deletes the document and closes its tab', async ({ page }) => {
  await openDoc(page, '# One');
  await newTab(page);
  await page.keyboard.type('# Two');
  await expect(page.locator('#filename')).toHaveText('Two.md');
  const asked: string[] = [];
  page.on('dialog', (d) => {
    asked.push(d.message());
    void (asked.length === 1 ? d.dismiss() : d.accept());
  });
  await page.locator('.tab', { hasText: 'Two' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click();
  await expect.poll(() => asked.length).toBe(1);
  expect(await names(page)).toEqual(['One', 'Two']); // dismissed: nothing happens
  await page.locator('.tab', { hasText: 'Two' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click();
  await expect(page.locator('.tab')).toHaveCount(1);
  await expect(page.locator('#filename')).toHaveText('One.md');
  expect((await storedDocs(page)).map((d) => d.name)).toEqual(['One.md']);
  // and it does not come back with Ctrl+Shift+T
  await page.keyboard.press('Control+Shift+t');
  await expect(page.locator('.tab')).toHaveCount(1);
});

test('Open Recent lists the last documents and switches to the one chosen', async ({ page }) => {
  await openDoc(page, '# One');
  await newTab(page);
  await page.keyboard.type('# Two');
  await expect(page.locator('#filename')).toHaveText('Two.md');
  await page.locator('.tab', { hasText: 'Two' }).locator('.tab-close').click();
  await expect(page.locator('#filename')).toHaveText('One.md');
  await page.locator('#btn-recent').click();
  await expect(page.getByRole('menuitem')).toHaveText(['Two', 'One']);
  await page.getByRole('menuitem', { name: 'Two' }).click();
  await expect(page.locator('#filename')).toHaveText('Two.md');
  await expect(page.locator('.tab')).toHaveCount(2);
});

test('in a browser without file handles, Open imports the file as a new document and says so', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'showOpenFilePicker', { value: undefined }));
  await openDoc(page, '# One');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#btn-open').click();
  await (await chooser).setFiles({ name: 'plan.md', mimeType: 'text/markdown', buffer: Buffer.from('# Plan\nx = 2') });
  await expect(page.locator('#filename')).toHaveText('Plan.md');
  await expect(page.locator('#notice')).toContainText('plan.md was imported');
  expect((await storedDocs(page)).map((d) => d.name).sort()).toEqual(['One.md', 'Plan.md']);
});
