import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { currencyCodes, lookupUnit, setRates } from '@kalkuel/engine';

const DEFAULT_URL = 'https://api.frankfurter.dev/v1/latest?base=EUR';
const TIMEOUT_MS = 5000;
const APPROXIMATE = 'Exchange rates: approximate (offline)\n';

interface Cached {
  rates: Record<string, number>;
  date: string;
  fetchedAt: string;
}

const today = () => new Date().toISOString().slice(0, 10);

function cacheFile() {
  const dir = process.env.KALKUEL_CACHE_DIR || join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'kalkuel');
  return join(dir, 'rates.json');
}

function readCache(): Cached | undefined {
  try {
    const c = JSON.parse(readFileSync(cacheFile(), 'utf8')) as Cached | null;
    return c && typeof c.rates === 'object' && c.rates !== null && typeof c.fetchedAt === 'string' ? c : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(c: Cached) {
  try {
    const file = cacheFile();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(c));
  } catch {
    /* cache directory not writable: rates still work, just not cached */
  }
}

async function fetchRates(): Promise<{ rates: Record<string, number>; date: string }> {
  const res = await fetch(process.env.KALKUEL_RATES_URL || DEFAULT_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(String(res.status));
  const json = (await res.json()) as { date?: string; rates?: Record<string, number> } | null;
  if (!json || typeof json.rates !== 'object' || json.rates === null) throw new Error('bad response');
  return { rates: json.rates, date: json.date ?? today() };
}

/** True if the text contains a currency code (`USD`) or a currency symbol (`€`, `$`). */
export function mentionsCurrency(text: string): boolean {
  const codes = new Set(currencyCodes());
  return text
    .split(/[^\p{L}\p{Sc}]+/u)
    .some((t) => codes.has(t) || (/\p{Sc}/u.test(t) && lookupUnit(t)?.currency !== undefined));
}

/**
 * Loads exchange rates: today's cache → live fetch (saved to the cache) → older cache
 * → built-in rates. With `offline`, it never fetches. Returns a note for stderr
 * when only the built-in rates are available.
 */
export async function loadRates(offline: boolean): Promise<string | undefined> {
  const cached = readCache();
  if (cached && (offline || cached.fetchedAt === today())) {
    setRates(cached.rates);
    return undefined;
  }
  if (!offline) {
    try {
      const live = await fetchRates();
      setRates(live.rates);
      writeCache({ rates: live.rates, date: live.date, fetchedAt: today() });
      return undefined;
    } catch {
      /* fall through to the older cache or the built-in rates */
    }
  }
  if (cached) {
    setRates(cached.rates);
    return undefined;
  }
  return APPROXIMATE;
}
