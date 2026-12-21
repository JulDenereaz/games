// The commit message convention, shared by the commit check and the release script.
//
//   [type] scope: summary        e.g.  [feat] underpurr: nuzzle a friend's cat with Q
//   [type!] scope: summary       a breaking change (also "BREAKING CHANGE:" in the body)
//
// The scope (lowercase: underpurr, solitaire, minesweeper, home, relay, docker, ci, …) is optional.

export const TYPES = {
  feat: 'Features',          // a new feature: minor version
  fix: 'Bug fixes',          // a bug fix: patch version
  perf: 'Performance',       // faster or lighter: patch version
  refactor: null,            // code change with the same behaviour
  style: null,               // formatting only
  docs: null,                // documentation only
  test: null,                // tests only
  build: null,               // Docker, dependencies, build setup
  ci: null,                  // GitHub workflows, scripts for them
  chore: null,               // anything else that ships nothing
  revert: null,              // undo an earlier commit
  release: null,             // the release commit itself (made by the release workflow)
};

export const HEADER = /^\[([a-z]+)(!)?\] (?:([a-z0-9][a-z0-9-]*): )?(\S.*)$/;
export const MAX_HEADER = 80;

export function parse(message) {
  const [header, ...rest] = message.trim().split('\n');
  const m = HEADER.exec(header);
  if (!m || !(m[1] in TYPES)) return null;
  const body = rest.join('\n');
  return { type: m[1], breaking: !!m[2] || /^BREAKING CHANGE:/m.test(body), scope: m[3] || null, subject: m[4], header };
}

// Problems with a message ([] when it is fine). Merge commits and git's fixup!/squash! are let through.
export function check(message) {
  const text = message.split('\n').filter((l) => !l.startsWith('#')).join('\n').trim();
  const header = text.split('\n')[0] || '';
  if (/^(Merge |fixup! |squash! |amend! )/.test(header)) return [];
  const problems = [];
  const m = HEADER.exec(header);
  if (!m) problems.push(`the first line must look like "[type] scope: summary" (scope optional), got: "${header}"`);
  else {
    if (!(m[1] in TYPES)) problems.push(`unknown type "${m[1]}": use one of ${Object.keys(TYPES).join(', ')}`);
    if (/[.!]$/.test(m[4].trim()) && !/\.\.\.$/.test(m[4])) problems.push('no full stop at the end of the summary');
  }
  if (header.length > MAX_HEADER) problems.push(`the first line is ${header.length} characters (at most ${MAX_HEADER})`);
  const second = text.split('\n')[1];
  if (second !== undefined && second.trim() !== '') problems.push('leave a blank line after the first line');
  return problems;
}
