import { expect, test } from '@playwright/test';
import { newTab, openDoc } from './helpers';

const appearance = (o: object) => ({ 'kalkuel:appearance': JSON.stringify(o) });

test('⌘K opens the palette with focus in the search field; Escape closes it and focuses the editor', async ({ page }) => {
  await openDoc(page, '1 + 1');
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette')).toBeVisible();
  await expect(page.locator('.pl-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#palette')).toHaveCount(0);
  await expect(page.locator('.cm-content')).toBeFocused();
});

test('"prev" finds Live Preview and Enter toggles it', async ({ page }) => {
  await openDoc(page, '# Hi\n1 + 1');
  const before = await page.locator('#tg-preview').isChecked();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('prev');
  await expect(page.locator('.pl-list li', { hasText: 'Live Preview' })).toBeVisible();
  await page.keyboard.type('iew');
  await page.keyboard.press('Enter');
  await expect(page.locator('#palette')).toHaveCount(0);
  expect(await page.locator('#tg-preview').isChecked()).toBe(!before);
});

test('↑/↓ move the selection', async ({ page }) => {
  await openDoc(page, '1 + 1');
  await page.keyboard.press('Control+k');
  await expect(page.locator('.pl-list li').first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.pl-list li').nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.pl-list li').first()).toHaveAttribute('aria-selected', 'true');
});

test('"theme nord" switches the theme', async ({ page }) => {
  await openDoc(page, '1 + 1', appearance({ mode: 'light' }));
  await page.keyboard.press('Control+k');
  await page.keyboard.type('theme nord');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+,');
  await expect(page.locator('#settings [data-theme-id="nord"]')).toHaveAttribute('aria-pressed', 'true');
});

test('"go to" lists the open tabs and switches', async ({ page }) => {
  await openDoc(page, 'first = 1');
  await newTab(page);
  await page.keyboard.type('second = 2');
  await expect(page.locator('.tab')).toHaveCount(2);
  const active = (await page.locator('.tab.active').innerText()).trim();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('go to');
  await expect(page.locator('.pl-list li')).toHaveCount(2);
  await page.locator('.pl-list li').filter({ hasNotText: active }).first().click();
  await expect(page.locator('.tab.active')).not.toContainText(active);
});

test('recently used commands come first after a reload', async ({ page }) => {
  await openDoc(page, '1 + 1');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('minimap');
  await page.keyboard.press('Enter');
  await page.reload();
  await page.keyboard.press('Control+k');
  await expect(page.locator('.pl-list li').first()).toContainText('Minimap');
});

test('works with the toolbar off', async ({ page }) => {
  await openDoc(page, '1 + 1', appearance({ toolbar: 'off' }));
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette')).toBeVisible();
});
