import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export class GitError extends Error {}

const git = (cwd, ...args) => {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    throw new GitError(error.code === 'ENOENT' ? 'git was not found' : String(error.stderr ?? error.message).trim().split('\n')[0]);
  }
};
const quiet = (cwd, ...args) => { try { return git(cwd, ...args); } catch { return undefined; } };

/** Changed files with their text before and after: [{ file, path, before: Buffer?, after: Buffer }] */
export function changes(cwd, { staged = false, ref = 'HEAD' } = {}) {
  const root = git(cwd, 'rev-parse', '--show-toplevel').toString().trim();
  const start = quiet(cwd, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`)?.toString().trim();
  if (!start && ref !== 'HEAD') throw new GitError(`unknown revision "${ref}"`);
  const base = start ?? git(cwd, 'hash-object', '-t', 'tree', '--stdin').toString().trim(); // no commit yet: the empty tree
  const names = git(root, 'diff', '--name-status', '-z', '-M', '--diff-filter=ACMR', ...(staged ? ['--cached'] : []), base, '--').toString().split('\0');
  const list = [];
  while (names.length > 1) {
    const status = names.shift();
    const from = names.shift();
    list.push({ from, file: /^[RC]/.test(status) ? names.shift() : from });
  }
  if (!staged) for (const file of git(root, 'ls-files', '--others', '--exclude-standard', '-z').toString().split('\0').filter(Boolean)) list.push({ file });
  return list.flatMap(({ from, file }) => {
    const path = join(root, file);
    let after;
    try { after = staged ? git(root, 'show', `:${file}`) : readFileSync(path); } catch { return []; } // submodule, or gone meanwhile
    return [{ file, path, before: from && quiet(root, 'show', `${base}:${from}`), after }];
  });
}
