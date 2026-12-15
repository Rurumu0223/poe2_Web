import test from 'node:test';
import assert from 'node:assert/strict';
import { cmpSemver } from '../semver.mjs';

test('semantic versions compare prerelease versions after lower releases', () => {
  assert.ok(cmpSemver('0.2.27-test.1', '0.2.26') > 0);
});

test('release versions compare after prereleases with the same core version', () => {
  assert.ok(cmpSemver('0.2.27-test.1', '0.2.27') < 0);
});

test('prerelease identifiers compare numerically and lexically', () => {
  assert.ok(cmpSemver('1.0.0-test.2', '1.0.0-test.1') > 0);
  assert.ok(cmpSemver('1.0.0-alpha', '1.0.0-beta') < 0);
});

test('build metadata does not change semantic version precedence', () => {
  assert.equal(cmpSemver('1.2.3+build.4', '1.2.3+build.5'), 0);
});

test('invalid versions cannot make an update overlay eligible', () => {
  assert.ok(Number.isNaN(cmpSemver('0.2.27-test.1', 'not-a-version')));
});
