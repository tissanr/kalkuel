#!/usr/bin/env node
// Changelog: what was built when and where, and which release shipped it.
//
// Every PR adds one file changelog.d/<name>.md with one or more lines
//   - YYYY-MM-DD · area · what changed
// (one file per PR, so parallel branches never conflict). At release time the
// files are collected into CHANGELOG.md, each line gets its PR number, the files are deleted.
//
//   node changelog.mjs check [base]          → this branch adds a valid entry (vs. git ref `base`, default origin/dev)
//   node changelog.mjs release <version> [date] → move changelog.d/* into a CHANGELOG.md section
//   node changelog.mjs notes <version>       → print that section's lines (release notes)
//   node changelog.mjs latest                → print the newest version in CHANGELOG.md
//
// Run from the repository root.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const AREAS = ['engine', 'web', 'cli', 'desktop', 'ci', 'pipeline', 'docs'];
export const DIR = 'changelog.d';
export const FILE = 'CHANGELOG.md';
const LINE_RE = new RegExp(`^- (\\d{4}-\\d{2}-\\d{2}) · (${AREAS.join('|')}) · (\\S.*?)( \\(#\\d+\\))?$`);
const SECTION_RE = /^## (v\S+) · (\d{4}-\d{2}-\d{2})$/;

const HEADER = `# Changelog

What was built when and where, and which release shipped it. Newest first.
Format: \`- date built · area · what (#PR)\`. Not yet released: the files in \`${DIR}/\`.
How to add an entry: AGENTS.md.
`;

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** Problems with one fragment's text; empty if it is fine. */
export function validate(text) {
  const lines = text.split('\n').filter((l) => l.trim());
  if (!lines.length) return ['is empty'];
  const errors = [];
  for (const l of lines) {
    const m = LINE_RE.exec(l);
    if (!m) errors.push(`bad line: "${l}" – expected "- YYYY-MM-DD · ${AREAS.join('|')} · what changed"`);
    else if (Number.isNaN(Date.parse(m[1]))) errors.push(`bad date in "${l}"`);
  }
  return errors;
}

const fragments = (cwd) =>
  existsSync(join(cwd, DIR)) ? readdirSync(join(cwd, DIR)).filter((f) => f.endsWith('.md')).sort() : [];

/** Checks every fragment and that at least one is new compared with `base`. */
export function check(cwd, base) {
  const errors = [];
  for (const f of fragments(cwd)) for (const e of validate(readFileSync(join(cwd, DIR, f), 'utf8'))) errors.push(`${DIR}/${f}: ${e}`);
  let before = [];
  try {
    before = git(['ls-tree', '--name-only', `${base}:${DIR}`], cwd).split('\n').filter(Boolean);
  } catch {
    /* base has no changelog.d yet */
  }
  const added = fragments(cwd).filter((f) => !before.includes(f));
  if (!added.length) errors.push(`no new changelog entry: add ${DIR}/<short-name>.md with "- YYYY-MM-DD · area · what changed" (see AGENTS.md)`);
  return { errors, added };
}

/** The PR that added `file`, from the merge or squash commit that brought it in. */
function prOf(cwd, file) {
  try {
    const [hash, subject] = git(['log', '-1', '--format=%H%n%s', '--diff-filter=A', '--', file], cwd).split('\n');
    if (!hash) return undefined;
    // Squash merge: GitHub appends " (#N)" to the subject.
    const squash = /\(#(\d+)\)$/.exec(subject);
    if (squash) return squash[1];
    // Merge commit: the oldest PR merge that has the commit in its history.
    const merges = git(['log', '--merges', '--ancestry-path', '--reverse', '--format=%s', `${hash}..HEAD`], cwd);
    return /Merge pull request #(\d+)/.exec(merges)?.[1];
  } catch {
    return undefined;
  }
}

function parse(text) {
  const sections = [];
  let cur;
  for (const l of text.split('\n')) {
    const m = SECTION_RE.exec(l);
    if (m) sections.push((cur = { version: m[1], date: m[2], lines: [] }));
    else if (cur && l.startsWith('- ')) cur.lines.push(l);
  }
  return sections;
}

const render = (sections) =>
  HEADER + sections.map((s) => `\n## ${s.version} · ${s.date}\n\n${s.lines.join('\n')}\n`).join('');

/** Moves all fragments into the section `version` (created on top, or extended if it is already on top). */
export function release(cwd, version, date) {
  const files = fragments(cwd);
  if (!files.length) return 0;
  const path = join(cwd, FILE);
  const sections = existsSync(path) ? parse(readFileSync(path, 'utf8')) : [];
  let top = sections[0];
  if (top?.version !== version) sections.unshift((top = { version, date, lines: [] }));
  top.date = date;
  const lines = [];
  for (const f of files) {
    const pr = prOf(cwd, join(DIR, f));
    for (const l of readFileSync(join(cwd, DIR, f), 'utf8').split('\n').filter((x) => x.trim())) {
      lines.push(pr && !/\(#\d+\)$/.test(l) ? `${l} (#${pr})` : l);
    }
  }
  top.lines = [...top.lines, ...lines].sort((a, b) => b.slice(2, 12).localeCompare(a.slice(2, 12))); // newest first, stable
  writeFileSync(path, render(sections));
  for (const f of files) rmSync(join(cwd, DIR, f));
  return lines.length;
}

export function notes(cwd, version) {
  const s = parse(readFileSync(join(cwd, FILE), 'utf8')).find((x) => x.version === version);
  return s ? s.lines.join('\n') : '';
}

export const latest = (cwd) => (existsSync(join(cwd, FILE)) ? parse(readFileSync(join(cwd, FILE), 'utf8'))[0]?.version ?? '' : '');

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [cmd, a, b] = process.argv.slice(2);
  const cwd = process.cwd();
  if (cmd === 'check') {
    const { errors, added } = check(cwd, a ?? 'origin/dev');
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exit(1);
    }
    console.log(`Changelog entry: ${added.join(', ')}`);
  } else if (cmd === 'release' && a) {
    console.log(`${release(cwd, a, b ?? new Date().toISOString().slice(0, 10))} entries moved into ${a}.`);
  } else if (cmd === 'notes' && a) {
    console.log(notes(cwd, a));
  } else if (cmd === 'latest') {
    console.log(latest(cwd));
  } else {
    console.error('usage: changelog.mjs check [base] | release <version> [date] | notes <version> | latest');
    process.exit(2);
  }
}
