import { lower } from './letters.js';

const WORD = /[\p{L}\p{M}]+/gu;
// Joined to code: digits, underscores, paths, addresses, "$name", "#id", "file.ext".
const GLUED_BEFORE = /[\d_@#$/\\=&]$|[\p{L}\d]\.$/u;
const GLUED_AFTER = /^(?:[\d_@\\/=]|\.[\p{L}\d]|\()/u;

/** Words of a (masked) text: { word, start, end, code } where code means "looks like part of a name or path". */
export function tokenize(text) {
  const tokens = [];
  for (const m of text.matchAll(WORD)) {
    const start = m.index;
    const end = start + m[0].length;
    const before = text.slice(Math.max(0, start - 2), start);
    const after = text.slice(end, end + 2);
    tokens.push({ word: m[0], start, end, code: GLUED_BEFORE.test(before) || GLUED_AFTER.test(after) || /\p{Ll}\p{Lu}/u.test(m[0]) || inSlug(text, start, end) });
  }
  return tokens;
}

// "ueber-uns" in quotes or brackets, "ueber-uns-seite" anywhere: a slug. "Peut-etre" and "E-Mail-Adresse" are prose.
function inSlug(text, start, end) {
  if (text[start - 1] !== '-' && text[end] !== '-') return false;
  let from = start;
  let to = end;
  while (/[\p{L}\d_-]/u.test(text[from - 1] ?? ' ')) from--;
  while (/[\p{L}\d_-]/u.test(text[to] ?? ' ')) to++;
  const chunk = text.slice(from, to);
  if (/^-|--|\d/.test(chunk)) return true;
  if (chunk !== lower(chunk)) return false;
  return /["'`([{]/.test(text[from - 1] ?? '') && /["'`)\]}]/.test(text[to] ?? '');
}

/** Offsets of line starts, for turning an offset into line and column. */
export function lineIndex(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return (offset) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) { const middle = (low + high + 1) >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; }
    return { line: low + 1, column: offset - starts[low] + 1 };
  };
}
