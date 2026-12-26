import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, parse, unsquash } from '../../scripts/commits.mjs';
import { plan, nextVersion, sectionOf } from '../../scripts/release.mjs';

test('commit messages: the [type] scope: summary convention', () => {
  assert.deepEqual(check("[feat] underpurr: nuzzle a friend's cat with Q"), []);
  assert.deepEqual(check('[fix] relay: drop dead sockets'), []);
  assert.deepEqual(check('[docs] explain the release flow\n\nMore words here.'), []);
  assert.deepEqual(check("Merge pull request #3 from x/release/next"), []);
  assert.equal(check('added stuff').length, 1);
  assert.equal(check('[feature] underpurr: x').length, 1, 'unknown type');
  assert.equal(check('[fix] underpurr: x.').length, 1, 'full stop');
  assert.equal(check('[fix] underpurr: x\nno blank line').length, 1);
  assert.equal(check('[fix] ' + 'x'.repeat(90)).length, 1, 'too long');
  assert.deepEqual(parse('[feat!] relay: new protocol'), { type: 'feat', breaking: true, scope: 'relay', subject: 'new protocol', header: '[feat!] relay: new protocol' });
  assert.equal(parse('[fix] thing\n\nBREAKING CHANGE: old saves are dropped').breaking, true);
});

test('versions: feat → minor, fix → patch, breaking → major, first release 1.0.0', () => {
  assert.equal(nextVersion('1.2.3', 'patch'), '1.2.4');
  assert.equal(nextVersion('1.2.3', 'minor'), '1.3.0');
  assert.equal(nextVersion('1.2.3', 'major'), '2.0.0');
  assert.equal(nextVersion(null, 'patch'), '1.0.0');
  const c = (sha, message) => ({ sha: sha.padEnd(40, '0'), message });
  assert.equal(plan('1.2.3', [c('a', '[docs] words'), c('b', '[test] more')]).next, null, 'nothing to release');
  assert.equal(plan('1.2.3', [c('a', '[fix] x: y'), c('b', '[docs] words')]).next, '1.2.4');
  assert.equal(plan('1.2.3', [c('a', '[fix] x: y'), c('b', '[feat] x: z')]).next, '1.3.0');
  assert.equal(plan('1.2.3', [c('a', '[feat!] x: z'), c('b', '[fix] y')]).next, '2.0.0');
  assert.equal(plan('1.2.3', [c('a', '[release] v1.2.3')]).next, null, 'the release commit itself is not a change');
});

test('the changelog section lists features and fixes, oldest first', () => {
  const p = plan('0.1.0', [
    { sha: 'cccccccc', message: '[fix] relay: second' },
    { sha: 'bbbbbbbb', message: '[feat] underpurr: first' },
    { sha: 'aaaaaaaa', message: '[ci] not listed' },
  ], '2026-12-21');
  assert.equal(p.notes, '## v0.2.0 (2026-12-21)\n\n### Features\n\n- **underpurr:** first (bbbbbbb)\n\n### Bug fixes\n\n- **relay:** second (ccccccc)\n');
  const log = `# Changelog\n\n${p.notes}\n## v0.1.0 (2026-12-01)\n\nold\n`;
  assert.equal(sectionOf(log, 'v0.2.0'), p.notes);
  assert.equal(sectionOf(log, 'v0.1.0'), '## v0.1.0 (2026-12-01)\n\nold\n');
});

test('a squashed pull request counts as the commits it was made of', () => {
  const body = '* [feat] home: one\n\nWhy.\n\n* not a commit\n\n* [fix] relay: two\n\n* [docs] three\n\n---------\n\nCo-authored-by: x <x@example.com>';
  const squashed = `Feat/some branch (#3)\n\n${body}`;
  assert.deepEqual(unsquash(squashed), ['[docs] three', '[fix] relay: two', '[feat] home: one\n\nWhy.\n\n* not a commit']);
  assert.ok(unsquash(squashed).every((m) => !check(m).length));
  const p = plan('1.2.3', [{ sha: 'aaaaaaaa', message: squashed }], '2026-12-26');
  assert.equal(p.next, '1.3.0');
  assert.match(p.notes, /\*\*home:\*\* one \(aaaaaaa\)[^]*\*\*relay:\*\* two \(aaaaaaa\)/);
  // a proper title stands for everything, and a wrong one without commits is still wrong
  assert.deepEqual(unsquash(`[feat] home: all of it (#3)\n\n${body}`).length, 1);
  assert.equal(check(unsquash('Feat/some branch (#3)\n\nwords')[0]).length, 1);
});
