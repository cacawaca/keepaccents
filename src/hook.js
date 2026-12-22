import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname } from 'node:path';
import { check } from './check.js';
import { decode, settingsFor } from './files.js';
import { fix } from './fix.js';
import { kindOf } from './prose.js';

const LONG = 3000; // characters; writing a long file twice costs more than correcting a few words
const unix = (text) => text.replace(/\r\n/g, '\n');

/**
 * Claude Code PreToolUse hook for Edit, Write, MultiEdit and NotebookEdit. Never approves anything. It denies the call
 * with the words to correct, or lets a long file through and names the words, or (mode "fix") corrects them itself.
 *
 * @param {object} input  the hook's stdin JSON
 * @param {{ mode?: 'auto'|'note'|'fix', lang?: string[], ignore?: string[] }} [options]
 * @returns {object|null} the hook's stdout JSON, or null for no output
 */
export function preToolUse(input, { mode = 'auto', lang = [], ignore = [] } = {}) {
  const change = changeOf(input?.tool_name, input?.tool_input ?? {});
  if (!change) return null;
  const { file, before, after, field, offset = 0 } = change;
  const findings = check(after, { file, old: before, ...settingsFor(dirname(file), { lang, ignore }) });
  const errors = findings.filter(({ level }) => level === 'error');
  const others = findings.filter(({ level }) => level !== 'error');
  const doubtful = others.length ? `\nCheck these too; they are right only in some sentences:\n${listed(others)}` : '';
  if (!errors.length) return others.some(({ level }) => level === 'warning') ? output({ additionalContext: `keepaccents: this text may have lost accents.${doubtful}` }) : null;

  if (mode === 'fix' && field) {
    const value = input.tool_input[field];
    const { text, fixed } = fix(value, errors.map((finding) => ({ ...finding, start: finding.start - offset, end: finding.end - offset })).filter(({ start, end }) => start >= 0 && end <= value.length));
    if (fixed.length === errors.length) {
      return output({ updatedInput: { ...input.tool_input, [field]: text }, additionalContext: `keepaccents corrected accents in the text you just wrote. The file now has:\n${listed(errors)}${doubtful}\nKeep writing words with their accents.` });
    }
  }
  if (mode === 'note' || (input.tool_name === 'Write' && after.length > LONG)) {
    return output({ additionalContext: `keepaccents: the text you just wrote has words without their accents. Correct exactly these words in ${file} now:\n${listed(errors)}${doubtful}` });
  }
  return output({
    permissionDecision: 'deny',
    permissionDecisionReason: [
      'keepaccents: not written, because words are missing their accents. Correct exactly these words and repeat the call:',
      listed(errors) + doubtful,
      'If a spelling is meant to be like this (a name, a code), add "keepaccents: ignore" in a comment on that line, or the word to "ignore" in .keepaccents.json.',
    ].join('\n'),
  });
}

const output = (fields) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...fields } });

function listed(findings) {
  const words = new Map();
  for (const { word, expected, line } of findings) {
    const key = `${word} -> ${expected.join(' or ')}`;
    if (!words.has(key)) words.set(key, new Set());
    words.get(key).add(line);
  }
  const rows = [...words].slice(0, 40).map(([key, lines]) => `- ${key} (line ${[...lines].slice(0, 5).join(', ')}${lines.size > 5 ? ', ...' : ''})`);
  return rows.concat(words.size > 40 ? [`- and ${words.size - 40} more words`] : []).join('\n');
}

// { file, before?, after, field?, offset? }: field is the input that holds the new text, offset its place in `after`.
function changeOf(tool, input) {
  const file = input.file_path ?? input.notebook_path;
  if (typeof file !== 'string') return null;
  if (tool === 'NotebookEdit') return typeof input.new_source === 'string' ? { file: `cell${input.cell_type === 'markdown' ? '.md' : '.py'}`, after: input.new_source, field: 'new_source' } : null;
  if (!kindOf(file) && extname(file)) return null;
  const current = existsSync(file) ? decode(readFileSync(file)) : '';
  if (current === undefined) return null;
  const before = unix(current);
  if (tool === 'Write') return typeof input.content === 'string' ? { file, before, after: unix(input.content), field: input.content.includes('\r') ? undefined : 'content' } : null;
  const edits = tool === 'Edit' ? [input] : tool === 'MultiEdit' && Array.isArray(input.edits) ? input.edits : null;
  if (!edits || edits.some(({ old_string: from, new_string: to }) => typeof from !== 'string' || typeof to !== 'string')) return null;
  let after = before;
  let offset;
  for (const { old_string: from, new_string: to, replace_all: all } of edits) {
    const at = after.indexOf(unix(from));
    if (at < 0) return edits.length === 1 ? { file, before: unix(from), after: unix(to), field: to.includes('\r') ? undefined : 'new_string' } : null;
    offset = at;
    after = all && from ? after.split(unix(from)).join(unix(to)) : after.slice(0, at) + unix(to) + after.slice(at + unix(from).length);
  }
  const single = edits.length === 1 && !edits[0].replace_all && !edits[0].new_string.includes('\r');
  return { file, before, after, offset, field: single ? 'new_string' : undefined };
}
