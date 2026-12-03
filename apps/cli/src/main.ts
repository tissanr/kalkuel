import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { evaluateDocument, type Locale } from '@kalkuel/engine';
import pkg from '../package.json' with { type: 'json' };
import { loadRates, mentionsCurrency } from './rates';

const HELP = `Usage: kalkuel [options] <expression…>
       kalkuel [options] <file.md>
       kalkuel [options] [-]        (reads the document from stdin)
       kalkuel open <file.md>       (opens the file in the desktop app)

Options:
  --json             print the result as JSON
  --locale en|de     number format (default: en; a document's frontmatter wins)
  --offline          do not fetch exchange rates
  --repl             interactive session
  --help             show this help
  --version          print the version
`;

class UsageError extends Error {}

function parseArgs(argv: string[]) {
  const o = { json: false, offline: false, repl: false, help: false, version: false, locale: undefined as Locale | undefined };
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--offline') o.offline = true;
    else if (a === '--repl') o.repl = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--version' || a === '-v') o.version = true;
    else if (a === '--locale' || a.startsWith('--locale=')) {
      const v = a === '--locale' ? argv[++i] : a.slice(9);
      if (v !== 'en' && v !== 'de') throw new UsageError(`Invalid locale: ${v ?? ''} (use en or de)`);
      o.locale = v;
    } else if (a.startsWith('--')) throw new UsageError(`Unknown option: ${a}`);
    else rest.push(a);
  }
  return { o, rest };
}

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function printDocument(src: string, locale: Locale | undefined, json: boolean) {
  const doc = evaluateDocument(src, { locale });
  if (json) {
    const lines: object[] = [];
    doc.lines.forEach((l, i) => {
      if (!l) return;
      if (l.mode === 'inline') lines.push({ line: i + 1, inline: l.inline.map((r) => (r.error !== undefined ? { error: r.error } : { text: r.text })) });
      else lines.push({ line: i + 1, ...(l.error !== undefined ? { error: l.error } : { text: l.text }) });
    });
    const vars: Record<string, string> = {};
    for (const [name, v] of doc.vars) vars[name] = v.text;
    return JSON.stringify({ lines, vars }, null, 2) + '\n';
  }
  const out = src.split('\n').map((text, i) => {
    const l = doc.lines[i];
    if (!l) return text;
    const show = (r: { text?: string; error?: string }) => (r.error !== undefined ? `⚠ ${r.error}` : r.text);
    if (l.mode !== 'inline') return `${text} → ${show(l)}`;
    let res = '';
    let pos = 0;
    for (const r of l.inline) {
      res += `${text.slice(pos, r.to)} → ${show(r)}`;
      pos = r.to;
    }
    return res + text.slice(pos);
  });
  return out.join('\n');
}

async function repl(locale: Locale | undefined, offline: boolean) {
  const tty = Boolean(process.stdin.isTTY);
  const rl = createInterface({ input: process.stdin, output: tty ? process.stdout : undefined, prompt: '> ', terminal: tty });
  let lines: string[] = [];
  let ratesLoaded = false;
  const show = (r: { text?: string; error?: string }) => (r.error !== undefined ? `⚠ ${r.error}` : r.text);
  if (tty) rl.prompt();
  for await (const input of rl) {
    const cmd = input.trim();
    if (cmd === ':quit') break;
    if (cmd === ':clear') lines = [];
    else {
      lines.push(input);
      let note: string | undefined;
      if (!ratesLoaded && mentionsCurrency(input)) {
        ratesLoaded = true;
        note = await loadRates(offline);
      }
      if (note) process.stderr.write(note);
      const l = evaluateDocument(lines.join('\n'), { locale }).lines[lines.length - 1];
      if (l) {
        const out = l.mode === 'inline' ? l.inline.map(show).join(', ') : show(l);
        if (out) process.stdout.write(out + '\n');
      }
    }
    if (tty) rl.prompt();
  }
  rl.close();
  return { code: 0 };
}

/** `kalkuel open <file>`: start the desktop app (KALKUEL_APP) detached with the file's absolute path. */
function openInApp(file: string | undefined) {
  if (!file) throw new UsageError('Usage: kalkuel open <file>');
  const path = resolve(file);
  if (!existsSync(path)) throw new UsageError(`File not found: ${file}`);
  const [cmd, ...args] = process.env.KALKUEL_APP
    ? [process.env.KALKUEL_APP]
    : process.platform === 'darwin'
      ? ['open', '-a', 'Kalkül']
      : ['kalkuel-desktop'];
  const child = spawn(cmd, [...args, path], { detached: true, stdio: 'ignore' });
  child.on('error', (e) => process.stderr.write(`Could not start ${cmd}: ${e.message}\n`));
  child.unref();
  return { code: 0 };
}

async function run(argv: string[]): Promise<{ out?: string; err?: string; code: number }> {
  const { o, rest } = parseArgs(argv);
  if (rest[0] === 'open' && !o.help && !o.version) return openInApp(rest[1]);
  if (o.help) return { out: HELP, code: 0 };
  if (o.version) return { out: `${pkg.version}\n`, code: 0 };
  if (o.repl || (rest.length === 0 && process.stdin.isTTY)) return repl(o.locale, o.offline);

  const isFile = rest.length === 1 && /\.(md|markdown|txt)$/i.test(rest[0]);
  if (isFile || rest.length === 0 || (rest.length === 1 && rest[0] === '-')) {
    let src: string;
    if (isFile) {
      try {
        src = readFileSync(rest[0], 'utf8');
      } catch {
        throw new UsageError(`File not found: ${rest[0]}`);
      }
    } else src = readStdin();
    const note = mentionsCurrency(src) ? await loadRates(o.offline) : undefined;
    return { out: printDocument(src, o.locale, o.json), err: note, code: 0 };
  }

  const text = rest.join(' ');
  const note = mentionsCurrency(text) ? await loadRates(o.offline) : undefined;
  const line = evaluateDocument(text, { locale: o.locale }).lines[0];
  const error = !line ? 'Not a calculation' : line.error;
  if (error !== undefined) {
    return o.json
      ? { out: JSON.stringify({ error }) + '\n', err: note, code: 1 }
      : { err: `${note ?? ''}${error}\n`, code: 1 };
  }
  return { out: o.json ? JSON.stringify({ text: line!.text }) + '\n' : `${line!.text}\n`, err: note, code: 0 };
}

try {
  const r = await run(process.argv.slice(2));
  if (r.out) process.stdout.write(r.out);
  if (r.err) process.stderr.write(r.err);
  process.exitCode = r.code;
} catch (e) {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
