#!/usr/bin/env node
// Checks commit messages against the convention in scripts/commits.mjs.
//   node scripts/commit-lint.mjs <message-file>        (the commit-msg hook)
//   node scripts/commit-lint.mjs --range <from> <to>   (CI: every commit in from..to)
//   node scripts/commit-lint.mjs --message "<text>"
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { check, unsquash, TYPES } from './commits.mjs';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' });
const args = process.argv.slice(2);
let messages = [];

if (args[0] === '--range') {
  let [from, to = 'HEAD'] = args.slice(1);
  const zero = !from || /^0+$/.test(from);
  // a new branch or the first push: only check the last commit
  const range = zero ? [`${to}~1..${to}`] : [`${from}..${to}`];
  if (zero && git('rev-list', '--count', to).trim() === '1') range[0] = to;
  const out = git('log', '--format=%H%x1f%B%x1e', ...range);
  messages = out.split('\x1e').map((s) => s.trim()).filter(Boolean).map((s) => { const [sha, body] = s.split('\x1f'); return unsquash(body).map((b) => ({ sha: sha.slice(0, 7), body: b })); }).flat();
} else if (args[0] === '--message') {
  messages = [{ sha: 'message', body: args[1] || '' }];
} else if (args[0]) {
  messages = [{ sha: 'this commit', body: fs.readFileSync(args[0], 'utf8') }];
} else {
  console.error('usage: commit-lint.mjs <file> | --range <from> <to> | --message <text>');
  process.exit(2);
}

let bad = 0;
for (const { sha, body } of messages) {
  const problems = check(body);
  if (!problems.length) continue;
  bad++;
  console.error(`✖ ${sha}: ${body.split('\n')[0]}`);
  for (const p of problems) console.error(`    ${p}`);
}
if (bad) {
  console.error(`\nCommit messages look like "[feat] underpurr: nuzzle a friend's cat with Q".`);
  console.error(`Types: ${Object.keys(TYPES).join(', ')}. See CLAUDE.md.`);
  process.exit(1);
}
if (args[0] === '--range') console.log(`✔ ${messages.length} commit message(s) follow the convention`);
