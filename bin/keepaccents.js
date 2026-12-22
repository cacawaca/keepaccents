#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = `keepaccents - find words that lost their accents ("fur" or "fuer" for "für")

Usage:
  keepaccents [check] <file|folder ...>   words that are only right with accents
  keepaccents check -                     the same for text on stdin
  keepaccents diff [--staged] [ref]       only changed lines in git (default ref: HEAD), and accents
                                          that were in the old text and are gone, in any language
  keepaccents compare <old> <new>         the same for two files
  keepaccents hook                        Claude Code PreToolUse hook (reads JSON on stdin)

Options:
  --lang <codes>     languages to expect, e.g. de or es,fr (default: recognised line by line);
                     de-CH accepts "Strasse"
  --ignore <words>   words to leave alone (comma separated, repeatable)
  --fix              write corrections; only words with a single possible spelling
  --strict           exit 1 on warnings too
  --json             machine-readable output
  --version, --help
  hook only: --note (never block), --fix (correct the text before it is written)

Word lists: %LISTED%. Settings file: .keepaccents.json { "lang": ["de"], "ignore": ["Mueller"] }.
A line with "keepaccents: ignore", or the line after it, is skipped.

Levels: error    no such word without accents, or the accents were there before
        warning  the plain spelling exists, but is rare (Spanish "ano", "numero")
        hint     both are common words ("esta", "ou"); shown only in lines with an error

Exit codes: 0 no errors, 1 errors found (after --fix: errors left), 2 bad usage or unreadable input.
`;

class UsageError extends Error {}

function options(args) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        lang: { type: 'string', multiple: true, default: [] }, ignore: { type: 'string', multiple: true, default: [] }, staged: { type: 'boolean' }, fix: { type: 'boolean' }, note: { type: 'boolean' },
        strict: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) { throw new UsageError(error.message); }
}

const split = (list) => list.flatMap((item) => item.split(',')).map((item) => item.trim()).filter(Boolean);
const shown = (file) => { const path = relative('.', file); return (path && !path.startsWith('..') ? path : file).replaceAll(sep, '/'); };

// [{ file, path?, text, old? }]; path is set when --fix may write.
async function inputs(verb, rest, { staged }) {
  const { decode, isFolder, walk } = await import('../src/files.js');
  const read = (path) => {
    let buffer;
    try { buffer = readFileSync(path); } catch (error) { throw new UsageError(`Cannot read ${path}: ${error.code === 'ENOENT' ? 'no such file' : error.code === 'EISDIR' ? 'it is a folder' : error.message}`); }
    const text = decode(buffer);
    if (text === undefined) throw new UsageError(`Cannot check ${path}: not UTF-8 text, or larger than 3 MB`);
    return text;
  };
  if (verb === 'diff') {
    if (rest.length > 1) throw new UsageError('diff takes one revision');
    const { changes } = await import('../src/git.js');
    const { kindOf } = await import('../src/prose.js');
    return changes('.', { staged, ref: rest[0] }).flatMap(({ file, path, before, after }) => {
      const text = kindOf(file) && decode(after);
      return text ? [{ file, path: staged ? undefined : path, text, old: (before && decode(before)) ?? '' }] : [];
    });
  }
  if (verb === 'compare') {
    if (rest.length !== 2) throw new UsageError('compare takes two files: the old one and the new one');
    return [{ file: rest[1], path: rest[1], old: read(rest[0]), text: read(rest[1]) }];
  }
  if (!rest.length) throw new UsageError('Nothing to check. Name files or folders, or use "diff".');
  return rest.flatMap((item) => {
    if (item === '-') return [{ file: '(stdin)', text: readFileSync(0, 'utf8') }];
    let folder;
    try { folder = isFolder(item); } catch { throw new UsageError(`Cannot read ${item}: no such file or folder`); }
    if (!folder) return [{ file: item, path: item, text: read(item) }];
    return walk(item).flatMap((file) => { const text = decode(readFileSync(file)); return text ? [{ file, path: file, text }] : []; });
  });
}

function print({ file, findings, fixed }) {
  const main = findings.filter(({ level }) => level !== 'hint');
  if (!main.length && !(fixed.length && findings.length)) return;
  console.log(file);
  for (const { line, column, level, reason, word, expected } of main) console.log(`  ${`${line}:${column}`.padEnd(9)}${level.padEnd(9)}${word} -> ${expected.join(' or ')}${reason === 'lost' ? '   (had its accents before)' : ''}`);
  const hints = new Map();
  for (const { level, word, expected } of findings) if (level === 'hint') { const key = `${word} (${expected.join(', ')}?)`; hints.set(key, (hints.get(key) ?? 0) + 1); }
  if (hints.size) console.log(`  ${fixed.length ? 'Not corrected, please read these lines' : 'Look at these in the same lines'}: ${[...hints].slice(0, 12).map(([key, n]) => key + (n > 1 ? ` x${n}` : '')).join(', ')}${hints.size > 12 ? ', ...' : ''}`);
  console.log('');
}

async function main() {
  const { values, positionals } = options(process.argv.slice(2));
  const { LISTED, check, fix } = await import('../src/index.js');
  if (values.help) { process.stdout.write(USAGE.replace('%LISTED%', LISTED.join(', '))); return 0; }
  if (values.version) { console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version); return 0; }
  const verb = ['check', 'diff', 'compare'].includes(positionals[0]) ? positionals.shift() : 'check';
  if (values.note) throw new UsageError('--note is for the hook');
  if (values.staged && verb !== 'diff') throw new UsageError('--staged needs "diff"');
  if (values.staged && values.fix) throw new UsageError('--fix cannot change the staged version. Run "keepaccents diff --fix" and stage the files again.');
  const { settingsFor } = await import('../src/files.js');
  const settings = settingsFor('.', { lang: split(values.lang), ignore: split(values.ignore) });
  const unknown = settings.lang.find((language) => !LISTED.includes(language));
  if (unknown) throw new UsageError(`No word list for "${unknown}". There are lists for ${LISTED.join(', ')}; "diff" and "compare" find lost accents in every language.`);

  const results = [];
  for (const { file, path, text, old } of await inputs(verb, positionals, values)) {
    let findings = check(text, { file, old, ...settings });
    let fixed = [];
    if (values.fix && path) {
      const result = fix(text, findings);
      if (result.fixed.length) { writeFileSync(path, result.text); fixed = result.fixed; findings = result.left; }
    }
    if (findings.length || fixed.length) results.push({ file: shown(file), findings, fixed });
  }

  const count = (level) => results.reduce((n, { findings }) => n + findings.filter((finding) => finding.level === level).length, 0);
  const [errors, warnings] = [count('error'), count('warning')];
  if (values.json) console.log(JSON.stringify({ errors, warnings, files: results }, null, 2));
  else {
    results.forEach(print);
    for (const { file, fixed } of results) if (fixed.length) console.log(`Corrected ${fixed.length} word${fixed.length === 1 ? '' : 's'} in ${file}: ${[...new Set(fixed.map(({ word, expected }) => `${word} -> ${expected[0]}`))].slice(0, 8).join(', ')}`);
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    console.log(errors + warnings ? `${plural(errors, 'error')}, ${plural(warnings, 'warning')}${values.fix ? ' left' : ''}.` : 'No missing accents found.');
  }
  return errors || (values.strict && warnings) ? 1 : 0;
}

// The hook must never break a session: on any problem it stays silent.
async function hook() {
  try {
    const args = process.argv.slice(3);
    const { values } = options(args);
    const { preToolUse } = await import('../src/hook.js');
    const mode = values.fix || process.env.KEEPACCENTS_MODE === 'fix' ? 'fix' : values.note || process.env.KEEPACCENTS_MODE === 'note' ? 'note' : 'auto';
    const result = preToolUse(JSON.parse(readFileSync(0, 'utf8')), { mode, lang: split([...values.lang, process.env.KEEPACCENTS_LANG ?? '']), ignore: split(values.ignore) });
    if (result) process.stdout.write(JSON.stringify(result));
  } catch (error) {
    if (process.env.KEEPACCENTS_DEBUG) console.error(error);
  }
  return 0;
}

try {
  process.exitCode = process.argv[2] === 'hook' ? await hook() : await main();
} catch (error) {
  console.error(error instanceof UsageError ? `${error.message}\nRun "keepaccents --help" for usage.` : `keepaccents: ${error.message}`);
  process.exitCode = 2;
}
