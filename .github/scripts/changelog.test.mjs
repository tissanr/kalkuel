// Tests for changelog.mjs on throwaway git repositories. Run: node --test .github/scripts/
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { check, latest, notes, release, validate } from './changelog.mjs';

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'changelog-test-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'dev');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'Test');
  git('commit', '-q', '--allow-empty', '-m', 'start');
  const put = (name, text) => {
    mkdirSync(join(dir, 'changelog.d'), { recursive: true });
    writeFileSync(join(dir, 'changelog.d', name), text);
  };
  return { dir, git, put };
}

test('validate accepts the format and names what is wrong', () => {
  assert.deepEqual(validate('- 2026-12-02 · engine · English error for a missing ")"\n'), []);
  assert.deepEqual(validate('- 2026-12-02 · cli · two\n- 2026-12-03 · docs · lines (#7)\n'), []);
  assert.equal(validate('').length, 1);
  assert.match(validate('- 2026-12-02 · kitchen · x')[0], /bad line/);
  assert.match(validate('* 2026-12-02 · engine · x')[0], /bad line/);
  assert.match(validate('- 02.12.2026 · engine · x')[0], /bad line/);
  assert.match(validate('- 2026-13-45 · engine · x')[0], /bad date/);
});

test('check wants a new valid entry compared with the base', () => {
  const { dir, git, put } = repo();
  assert.match(check(dir, 'HEAD').errors[0], /no new changelog entry/);
  put('a.md', '- 2026-12-02 · web · something\n');
  assert.deepEqual(check(dir, 'HEAD'), { errors: [], added: ['a.md'] }); // uncommitted counts
  git('add', '-A');
  git('commit', '-q', '-m', 'a');
  assert.match(check(dir, 'HEAD').errors[0], /no new changelog entry/); // already on the base
  put('b.md', 'nonsense\n');
  assert.match(check(dir, 'HEAD').errors[0], /b\.md: bad line/);
});

test('release collects entries with PR numbers, newest first, and deletes the files', () => {
  const { dir, git, put } = repo();
  // squash-merged PR #3
  put('squash.md', '- 2026-12-01 · engine · squashed\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'Squashed thing (#3)');
  // PR #4 with a merge commit
  git('switch', '-q', '-c', 'feature');
  put('merged.md', '- 2026-12-02 · cli · merged one\n- 2026-12-02 · docs · and its docs\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'feature work');
  git('switch', '-q', 'dev');
  git('merge', '-q', '--no-ff', 'feature', '-m', 'Merge pull request #4 from me/feature');

  assert.equal(release(dir, 'v2026.12.05', '2026-12-05'), 3);
  assert.equal(existsSync(join(dir, 'changelog.d', 'squash.md')), false);
  assert.equal(latest(dir), 'v2026.12.05');
  assert.equal(
    notes(dir, 'v2026.12.05'),
    '- 2026-12-02 · cli · merged one (#4)\n- 2026-12-02 · docs · and its docs (#4)\n- 2026-12-01 · engine · squashed (#3)',
  );
  assert.match(readFileSync(join(dir, 'CHANGELOG.md'), 'utf8'), /^# Changelog\n[\s\S]*\n## v2026\.12\.05 · 2026-12-05\n\n- 2026-12-02/);
});

test('a second release run extends the open section, a new version goes on top', () => {
  const { dir, git, put } = repo();
  put('one.md', '- 2026-12-01 · web · one\n');
  release(dir, 'v1', '2026-12-01');
  put('two.md', '- 2026-12-02 · web · two (#9)\n');
  release(dir, 'v1', '2026-12-02');
  assert.equal(notes(dir, 'v1'), '- 2026-12-02 · web · two (#9)\n- 2026-12-01 · web · one');
  put('three.md', '- 2026-12-03 · ci · three\n');
  release(dir, 'v2', '2026-12-03');
  assert.equal(latest(dir), 'v2');
  assert.equal(notes(dir, 'v1'), '- 2026-12-02 · web · two (#9)\n- 2026-12-01 · web · one');
  assert.equal(release(dir, 'v3', '2026-12-04'), 0); // nothing to release: no change
  assert.equal(latest(dir), 'v2');
  git('status'); // still a valid repo
});
