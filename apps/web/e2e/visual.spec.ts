// Screenshots of the main views.
// - Every run writes them to apps/web/shots/ – look at them after UI changes (AGENTS.md).
// - In CI (Linux) they are compared with e2e/__screenshots__/. Update those after an intended
//   change with the "Update screenshots" workflow (Actions → Run workflow on your branch).
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { openDoc } from './helpers';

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

test('calc block, cursor outside and inside', async ({ page }) => {
  await openDoc(page, FENCES, LIGHT);
  await page.locator('.cm-line', { hasText: 'More prose' }).click();
  await shot(page, 'fences');
  await page.locator('.cm-line', { hasText: 'rent * 12' }).click();
  await shot(page, 'fences-editing');
});
