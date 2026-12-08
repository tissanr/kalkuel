import { expect, test } from '@playwright/test';
import { COMMANDS, shortcutLabel } from '../src/commands';
import { openDoc, resultOf } from './helpers';

test('⌘, opens the settings page; Escape and ⌘, close it', async ({ page }) => {
  await openDoc(page, '1 + 1');
  await expect(page.locator('#settings')).toHaveCount(0);
  await page.keyboard.press('Control+,');
  await expect(page.locator('#settings')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#settings')).toHaveCount(0);
  await page.keyboard.press('Control+,');
  await expect(page.locator('#settings')).toBeVisible();
  await page.keyboard.press('Control+,');
  await expect(page.locator('#settings')).toHaveCount(0);
  await page.keyboard.press('Control+,');
  await page.locator('.st-close').click();
  await expect(page.locator('#settings')).toHaveCount(0);
});

test('changes on the settings page apply right away, survive a reload and show in the popover', async ({ page }) => {
  await openDoc(page, '1 + 1', { 'kalkuel:appearance': JSON.stringify({ mode: 'light' }) });
  await expect(resultOf(page, '1 + 1')).toBeVisible();
  await page.keyboard.press('Control+,');
  await page.locator('#settings [data-mode="dark"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#settings [data-theme-id="nord"]').click();
  await page.locator('#settings [data-cmd="results"]').uncheck();
  await expect(page.locator('body')).toHaveClass(/hide-results/);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveClass(/hide-results/);
  await expect(page.locator('#tg-results')).not.toBeChecked();
  await page.locator('#btn-theme').click();
  await expect(page.locator('#appearance [data-theme-id="nord"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#appearance [data-mode="dark"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+,');
  await expect(page.locator('#settings [data-cmd="results"]')).not.toBeChecked();
  await expect(page.locator('#settings [data-theme-id="nord"]')).toHaveAttribute('aria-pressed', 'true');
});

test('the Keyboard list shows every command with a shortcut', async ({ page }) => {
  await openDoc(page, '1 + 1');
  await page.keyboard.press('Control+,');
  const withKeys = COMMANDS.filter((c) => c.shortcut);
  expect(withKeys.length).toBeGreaterThan(5);
  await expect(page.locator('.st-keys dt')).toHaveText(withKeys.map((c) => c.title));
  await expect(page.locator('.st-keys kbd')).toHaveText(withKeys.map((c) => shortcutLabel(c.shortcut!, false)));
});
