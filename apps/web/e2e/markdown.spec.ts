// How Markdown looks in the editor: with Live Preview, syntax is hidden except where the cursor is.
import { expect, test, type Page } from '@playwright/test';
import { openDoc } from './helpers';

const line = (page: Page, i: number) => page.locator('.cm-content > .cm-line').nth(i);

const DOC = ['# Title', 'Some **bold** and `code`.', '> quoted', '- item', '', '```calc', 'a = 2', 'a * 3', '```', '', 'end'].join('\n');

test('live preview hides Markdown syntax away from the cursor', async ({ page }) => {
  await openDoc(page, DOC);
  await line(page, 10).click(); // the editor starts with the cursor on the first line
  await expect(line(page, 0)).toHaveText('Title');
  await expect(line(page, 1)).toHaveText('Some bold and code.');
  await expect(line(page, 2)).toHaveText('quoted');
  await expect(line(page, 3)).toHaveText('• item');
});

test('code fences are hidden and the info string becomes a label', async ({ page }) => {
  await openDoc(page, DOC);
  const first = line(page, 5);
  await expect(first).toHaveClass(/cm-md-codeblock-first/);
  await expect(first.locator('.cm-md-codeinfo')).toHaveText('calc');
  await expect(first).not.toContainText('```');
  await expect(line(page, 8)).toHaveClass(/cm-md-codeblock-last/);
  await expect(line(page, 8)).toHaveText('');
  await expect(line(page, 7).locator('.cm-calc-result')).toHaveText('6');
});

test('fences come back while the cursor is inside the block', async ({ page }) => {
  await openDoc(page, DOC);
  await line(page, 6).click();
  await expect(line(page, 5)).toHaveText('```calc');
  await expect(line(page, 8)).toHaveText('```');
  await line(page, 10).click();
  await expect(line(page, 5)).not.toContainText('```');
});

test('the cursor line shows its own syntax', async ({ page }) => {
  await openDoc(page, DOC);
  await line(page, 1).click();
  await expect(line(page, 1)).toHaveText('Some **bold** and `code`.');
  await expect(line(page, 0)).toHaveText('Title');
});

test('without Live Preview all syntax is visible', async ({ page }) => {
  await openDoc(page, DOC);
  await page.locator('label:has(#tg-preview)').click();
  await expect(line(page, 0)).toHaveText('# Title');
  await expect(line(page, 1)).toHaveText('Some **bold** and `code`.');
  await expect(line(page, 5)).toHaveText('```calc');
  await expect(line(page, 8)).toHaveText('```');
});
