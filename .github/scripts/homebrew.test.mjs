import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appVersion, brewVersion, cask, formula } from './homebrew.mjs';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

test('version from the release tag', () => {
  assert.equal(brewVersion('v2026.12.04'), '2026.12.04');
  assert.equal(brewVersion('v2026.12.04.2'), '2026.12.04.2');
  assert.equal(brewVersion('v1.0.0'), '1.0.0');
  assert.equal(brewVersion('v1.12.3'), '1.12.3');
  assert.throws(() => brewVersion('2026.12.04'));
  assert.throws(() => brewVersion('v1.0'));
  assert.throws(() => brewVersion('v1'));
});

test('formula points at the CLI tarball of the release', () => {
  const f = formula('v2026.12.04', A);
  assert.match(f, /url "https:\/\/github\.com\/tissanr\/kalkuel\/releases\/download\/v2026\.12\.04\/kalkuel-2026\.12\.04\.tar\.gz"/);
  assert.match(f, /version "2026\.12\.04"/);
  assert.match(f, new RegExp(`sha256 "${A}"`));
  assert.match(f, /depends_on "node"/);
});

test('cask points at the universal .dmg of the release', () => {
  const c = cask('v2026.12.04.2', B);
  assert.match(c, /version "2026\.12\.04\.2"/);
  assert.match(c, new RegExp(`sha256 "${B}"`));
  assert.match(c, /url "https:\/\/github\.com\/tissanr\/kalkuel\/releases\/download\/v#\{version\}\/Kalkuel-#\{version\}-universal\.dmg"/);
  assert.match(c, /app "Kalkül\.app"/);
});

test('rejects a broken checksum', () => {
  assert.throws(() => formula('v2026.12.04', 'abc'));
  assert.throws(() => cask('v2026.12.04', ''));
});

test('semver for the app and CLI builds', () => {
  assert.equal(appVersion('v2026.12.04'), '2026.12.4');
  assert.equal(appVersion('v2026.01.09.2'), '2026.1.9-2');
  assert.equal(appVersion('v1.0.0'), '1.0.0');
});
