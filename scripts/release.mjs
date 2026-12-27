#!/usr/bin/env node
// Versions and changelog from the commit messages since the last release tag (vX.Y.Z).
//
//   node scripts/release.mjs plan              → JSON: { current, next, bump, notes } (next null: nothing to release)
//   node scripts/release.mjs prepare           → writes VERSION and the new CHANGELOG.md section, prints the version
//   node scripts/release.mjs notes <vX.Y.Z>    → that version's CHANGELOG.md section (for the GitHub release)
//
// feat → minor, fix / perf → patch, a breaking change → major. Other types are not released on
// their own (they ride along with the next release). The first release is 1.0.0.
// Used by the release job in .github/workflows/ci.yml.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse, unsquash, TYPES } from './commits.mjs';

const BUMPS = ['patch', 'minor', 'major'];
export const FIRST = '1.0.0';

export function bumpFor(commits) {
  let b = -1;
  for (const c of commits) {
    if (c.breaking) b = Math.max(b, 2);
    else if (c.type === 'feat') b = Math.max(b, 1);
    else if (c.type === 'fix' || c.type === 'perf') b = Math.max(b, 0);
  }
  return b < 0 ? null : BUMPS[b];
}

export function nextVersion(current, bump) {
  if (!bump) return null;
  if (!current) return FIRST;
  const [ma, mi, pa] = current.split('.').map(Number);
  return bump === 'major' ? `${ma + 1}.0.0` : bump === 'minor' ? `${ma}.${mi + 1}.0` : `${ma}.${mi}.${pa + 1}`;
}

// commits: [{ sha, message }] (newest first, as git log gives them)
export function plan(current, commits, date = new Date().toISOString().slice(0, 10)) {
  const parsed = commits.flatMap((c) => unsquash(c.message).map((m) => ({ ...parse(m), sha: c.sha }))).filter((c) => c.type && c.type !== 'release');
  const bump = bumpFor(parsed);
  const next = nextVersion(current, bump);
  if (!next) return { current, next: null, bump: null, notes: '' };
  const lines = [`## v${next} (${date})`, ''];
  if (!current) lines.push('The first versioned release: the game picker with Solitaire, Minesweeper and Underpurr (with multiplayer).', '');
  const breaking = parsed.filter((c) => c.breaking);
  const item = (c) => `- ${c.scope ? `**${c.scope}:** ` : ''}${c.subject} (${c.sha.slice(0, 7)})`;
  if (breaking.length) lines.push('### Breaking changes', '', ...breaking.map(item), '');
  for (const [type, title] of Object.entries(TYPES)) {
    if (!title) continue;
    const list = parsed.filter((c) => c.type === type && !c.breaking).reverse();   // oldest first
    if (list.length) lines.push(`### ${title}`, '', ...list.map(item), '');
  }
  return { current, next, bump, notes: lines.join('\n').trim() + '\n' };
}

export function sectionOf(changelog, version) {
  const v = version.replace(/^v/, '');
  const start = changelog.indexOf(`## v${v} `);
  if (start < 0) return null;
  const end = changelog.indexOf('\n## v', start + 1);
  return changelog.slice(start, end < 0 ? undefined : end).trim() + '\n';
}

// ------------------------------------------------------------------------------------------
// CLI

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function lastTag() {
  try { return git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*.[0-9]*.[0-9]*'); } catch { return null; }
}

function commitsSince(tag) {
  const out = git('log', '--format=%H%x1f%B%x1e', ...(tag ? [`${tag}..HEAD`] : []));
  return out.split('\x1e').map((s) => s.trim()).filter(Boolean).map((s) => { const [sha, message] = s.split('\x1f'); return { sha, message }; });
}

function main() {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'plan' || cmd === 'prepare') {
    const tag = lastTag();
    const p = plan(tag ? tag.slice(1) : null, commitsSince(tag));
    if (cmd === 'plan') return console.log(JSON.stringify(p, null, 2));
    if (!p.next) { console.error('nothing to release'); process.exit(1); }
    const old = fs.existsSync('CHANGELOG.md') ? fs.readFileSync('CHANGELOG.md', 'utf8') : '';
    const head = '# Changelog\n\nAll notable changes, newest first. Written by scripts/release.mjs from the commit messages.\n';
    const rest = old.startsWith('# Changelog') ? old.slice(old.indexOf('\n## ') + 1 || old.length) : old;
    fs.writeFileSync('CHANGELOG.md', `${head}\n${p.notes}\n${rest}`.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n');
    fs.writeFileSync('VERSION', p.next + '\n');
    return console.log(p.next);
  }
  if (cmd === 'notes') {
    const s = sectionOf(fs.readFileSync('CHANGELOG.md', 'utf8'), arg || '');
    if (!s) { console.error(`no CHANGELOG.md section for ${arg}`); process.exit(1); }
    return process.stdout.write(s);
  }
  console.error('usage: release.mjs plan | prepare | notes <vX.Y.Z>');
  process.exit(2);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
