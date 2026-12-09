import { expect, type Page } from '@playwright/test';

/** Fixed exchange rates, so results never depend on the day the test runs. */
export const RATES = { USD: 1.25, GBP: 0.8, CHF: 0.95 };

/**
 * Opens Kalkül with `doc` as the document, offline-safe and deterministic. `settings` are localStorage entries.
 * The store (IndexedDB) starts empty; `doc` is handed over like a document from before the workspace
 * (`kalkuel:doc`), so the app migrates it into the store and shows it. The unchanged example is not
 * migrated, but an empty store shows the example anyway.
 */
export async function openDoc(page: Page, doc: string, settings: Record<string, string> = {}) {
  await page.route('https://api.frankfurter.dev/**', (r) =>
    r.fulfill({ json: { date: '2026-01-02', rates: RATES } }),
  );
  await page.addInitScript(
    ([d, extra]) => {
      if (sessionStorage.getItem('e2e:seeded')) return; // keep state across reloads
      sessionStorage.setItem('e2e:seeded', '1');
      indexedDB.deleteDatabase('kalkuel'); // runs before the app opens the database
      localStorage.clear();
      localStorage.setItem('kalkuel:doc', d);
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    },
    [doc, settings] as const,
  );
  await page.goto('/');
  await expect(page.locator('#status-rates')).toContainText('2026-01-02');
  await expect(page.locator('body')).toHaveAttribute('data-ready', '');
}

/** The documents in the browser store (IndexedDB), as the app keeps them. */
export function storedDocs(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ id: string; name: string; text: string }[]>((resolve, reject) => {
        const r = indexedDB.open('kalkuel');
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const get = r.result.transaction('docs').objectStore('docs').getAll();
          get.onsuccess = () => {
            r.result.close();
            resolve(get.result);
          };
        };
      }),
  );
}

/** Ctrl+T: waits until the new, empty document is on screen, so that typing goes into it. */
export async function newTab(page: Page) {
  const before = await page.locator('.tab').count();
  await page.keyboard.press('Control+t');
  await expect(page.locator('.tab')).toHaveCount(before + 1);
  await expect(page.locator('.cm-placeholder')).toBeVisible();
}

/** Result shown in the result column for the line whose source is exactly `src`. */
export function resultOf(page: Page, src: string) {
  return page.locator('.cm-line', { hasText: src }).first().locator('.cm-calc-result');
}

/** Opens a document with one line and expects its result. */
export async function expectLine(page: Page, src: string, result: string) {
  await openDoc(page, src);
  await expect(resultOf(page, src)).toHaveText(result);
}
