import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { preToolUse } from '../src/hook.js';

const folder = mkdtempSync(join(tmpdir(), 'keepaccents-'));
process.on('exit', () => rmSync(folder, { recursive: true, force: true }));
const file = join(folder, 'text.md');
writeFileSync(file, 'Die Lösung für alle.\r\nHier war schon ein Fehler, naemlich dieser.\r\n');

const run = (tool_name, tool_input, options) => preToolUse({ tool_name, tool_input: { file_path: file, ...tool_input } }, options)?.hookSpecificOutput;
const edit = (old_string, new_string, options) => run('Edit', { old_string, new_string }, options);

test('denies an edit and names exactly the words, with their lines', () => {
  const result = edit('Hier war', 'Die Stoerung kommt spater wieder.\nHier war');
  assert.equal(result.permissionDecision, 'deny');
  assert.match(result.permissionDecisionReason, /- Stoerung -> Störung \(line 2\)\n- spater -> später \(line 2\)/);
  assert.doesNotMatch(result.permissionDecisionReason, /naemlich/, 'an old mistake is not the fault of this edit');
});

test('accents that were in the file: found in an Edit and in a Write', () => {
  assert.match(edit('Die Lösung für alle.', 'Die Lösung fur alle Leute.').permissionDecisionReason, /- fur -> für \(line 1\)/);
  assert.match(run('Write', { content: 'Die Losung für alle.\nHier war schon ein Fehler, naemlich dieser.\n' }).permissionDecisionReason, /- Losung -> Lösung/);
});

test('silent for correct text, other tools, unknown files and odd input', () => {
  assert.equal(edit('alle', 'alle Benutzer'), undefined);
  assert.equal(edit('naemlich', 'nämlich'), undefined);
  assert.equal(run('Read', {}), undefined);
  assert.equal(run('Write', { content: 'Die Loesung fuer das Problem ist da.', file_path: join(folder, 'a.png') }), undefined);
  for (const input of [null, {}, { tool_name: 'Edit' }, { tool_name: 'Edit', tool_input: { file_path: file } }, { tool_name: 'MultiEdit', tool_input: { file_path: file, edits: [{}] } }]) assert.equal(preToolUse(input), null);
});

test('a long new file is let through with a note, never approved', () => {
  const content = `${'Das ist ein Satz.\n'.repeat(250)}Die Loesung fuer das Problem ist da.\n`;
  const result = run('Write', { content, file_path: join(folder, 'new.md') });
  assert.equal(result.permissionDecision, undefined);
  assert.match(result.additionalContext, /- Loesung -> Lösung \(line 251\)/);
  assert.equal(edit('alle', 'alle, fuer immer', { mode: 'note' }).permissionDecision, undefined);
});

test('fix mode corrects the input and leaves the other fields and the decision alone', () => {
  const result = edit('alle', 'die Loesung fuer alle', { mode: 'fix' });
  assert.deepEqual(result.updatedInput, { file_path: file, old_string: 'alle', new_string: 'die Lösung für alle' });
  assert.equal(result.permissionDecision, undefined);
  assert.match(result.additionalContext, /fuer -> für/);
  // Two possible spellings: nobody but the author can decide.
  assert.equal(run('Write', { file_path: join(folder, 'fr.md'), content: 'Le eleve est dans la salle avec le professeur.' }, { mode: 'fix' }).permissionDecision, 'deny');
});

test('MultiEdit, NotebookEdit, replace_all, text that is not in the file', () => {
  assert.equal(run('MultiEdit', { edits: [{ old_string: 'alle', new_string: 'viele' }, { old_string: 'viele', new_string: 'viele, spaeter auch fuer andere' }] }).permissionDecision, 'deny');
  assert.equal(preToolUse({ tool_name: 'NotebookEdit', tool_input: { notebook_path: join(folder, 'a.ipynb'), cell_type: 'markdown', new_source: 'Die Loesung fuer das Problem ist da.' } }).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(run('Edit', { old_string: 'Die', new_string: 'Fuer alle: die Loesung', replace_all: true }).permissionDecision, 'deny');
  assert.match(edit('not there für', 'not there fur').permissionDecisionReason, /fur -> für/);
});

test('settings file and the real process', () => {
  const hook = (input, args = []) => spawnSync(process.execPath, [new URL('../bin/keepaccents.js', import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i, ''), 'hook', ...args], { input, encoding: 'utf8' });
  const input = JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'alle', new_string: 'Herrn Loesung' } });
  assert.match(hook(input).stdout, /Loesung -> Lösung/);
  assert.equal(hook(input, ['--ignore', 'Loesung']).stdout, '');
  writeFileSync(join(folder, '.keepaccents.json'), '{ "ignore": "Loesung" }');
  assert.equal(hook(input).stdout, '');
  for (const broken of ['', 'not json', '[]']) assert.deepEqual([hook(broken).status, hook(broken).stdout, hook(broken).stderr], [0, '', '']);
  assert.ok(readFileSync(file, 'utf8').startsWith('Die Lösung für'), 'the hook never writes');
});
