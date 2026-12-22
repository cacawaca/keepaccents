import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../bin/keepaccents.js', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'keepaccents-'));
process.on('exit', () => rmSync(folder, { recursive: true, force: true }));
const run = (args, input) => { const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], { cwd: folder, encoding: 'utf8', input }); return { status, stdout, stderr }; };
const git = (...args) => { const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { cwd: folder, encoding: 'utf8' }); assert.equal(result.status, 0, result.stderr); };
const write = (name, text) => writeFileSync(join(folder, name), text);

test('usage, version and errors', () => {
  assert.equal(run(['--help']).status, 0);
  assert.match(run(['--version']).stdout, /^\d+\.\d+\.\d+/);
  for (const args of [[], ['--nope'], ['missing.md'], ['compare', 'a'], ['--staged', '.'], ['diff', '--staged', '--fix'], ['--lang', 'xx', '.'], ['--note', '.']]) {
    const { status, stderr } = run(args);
    assert.equal(status, 2, args.join(' '));
    assert.doesNotMatch(stderr, /at .*\.js:\d+/);
  }
  write('binary.md', Buffer.from([0xff, 0xfe, 0x41, 0x00]));
  assert.match(run(['binary.md']).stderr, /not UTF-8/);
  assert.equal(run(['diff']).status, 2, 'no git repository');
  rmSync(join(folder, 'binary.md'));
});

test('check: folder, stdin, --json, --strict, and skipped folders', () => {
  mkdirSync(join(folder, 'node_modules'));
  write('node_modules/x.md', 'Die Loesung fuer das Problem ist da.');
  write('ok.md', 'Die Lösung für das Problem ist da.');
  assert.equal(run(['.']).status, 0);
  write('es.md', 'La empresa tiene 7 anos de vida en el mercado.');
  assert.deepEqual([run(['.']).status, run(['.', '--strict']).status], [0, 1]);
  const { status, stdout } = run(['-', '--json'], 'Bitte die Datei fuer alle loeschen.');
  assert.equal(status, 1);
  assert.deepEqual(JSON.parse(stdout).files[0].findings.map(({ line, column, word, expected }) => [line, column, word, expected]), [[1, 17, 'fuer', ['für']], [1, 27, 'loeschen', ['löschen']]]);
  rmSync(join(folder, 'es.md'));
});

const rest = Array.from({ length: 12 }, (_, n) => `Zeile ${n}.\n`).join('');

test('diff: changed, renamed, staged and new files; an unborn branch', () => {
  write('ok.md', 'Die Lösung für das Problem ist da.\nHier steht fuer immer ein alter Fehler.\n');
  write('größe.md', `Çok güzel bir gün, değil mi?\n${rest}`);
  write('.gitignore', 'node_modules\n');
  git('init', '-q');
  assert.match(run(['diff']).stdout, /fuer -> für/);
  git('add', '.gitignore', 'ok.md', 'größe.md');
  git('commit', '-qm', 'x');
  assert.equal(run(['diff']).status, 0);
  write('ok.md', 'Die Losung für das Problem ist da.\nHier steht fuer immer ein alter Fehler.\n');
  git('mv', 'größe.md', 'neu.md');
  write('neu.md', `Cok guzel bir gun, değil mi?\n${rest}`);
  write('neu.txt', 'Eine Pruefung');
  const { status, stdout } = run(['diff']);
  assert.equal(status, 1);
  assert.match(stdout, /Losung -> Lösung {3}\(had its accents before\)/);
  assert.match(stdout, /Cok -> Çok[\s\S]*guzel -> güzel[\s\S]*gun -> gün/);
  assert.match(stdout, /Pruefung -> Prüfung/);
  assert.doesNotMatch(stdout, /fuer/);
  assert.equal(run(['diff', '--staged']).status, 0, 'the staged version is still right');
  git('add', '-A', '--', '*.md');
  assert.equal(run(['diff', '--staged']).status, 1);
  assert.equal(run(['diff', 'nowhere']).status, 2);
  assert.equal(run(['diff', '--fix']).status, 0);
  assert.equal(readFileSync(join(folder, 'ok.md'), 'utf8'), 'Die Lösung für das Problem ist da.\nHier steht fuer immer ein alter Fehler.\n');
  assert.match(readFileSync(join(folder, 'neu.md'), 'utf8'), /^Çok güzel bir gün/);
});

test('compare', () => {
  write('old.txt', 'žluťoučký kůň');
  write('new.txt', 'zlutoucky kun');
  assert.match(run(['compare', 'old.txt', 'new.txt']).stdout, /zlutoucky -> žluťoučký/);
  assert.equal(run(['compare', 'old.txt', 'old.txt']).status, 0);
});
