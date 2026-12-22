import { lineIndex } from './tokens.js';

/** Replace words that have exactly one right spelling. Returns the new text, what was fixed and what is left, with new positions. */
export function fix(text, findings) {
  const fixed = [];
  const left = [];
  let result = '';
  let at = 0;
  for (const finding of findings) {
    const { start, end, level, expected } = finding;
    result += text.slice(at, start);
    const target = level === 'error' && expected.length === 1 ? fixed : left;
    const word = target === fixed ? expected[0] : text.slice(start, end);
    target.push(target === fixed ? finding : { ...finding, start: result.length, end: result.length + word.length });
    result += word;
    at = end;
  }
  result += text.slice(at);
  const position = lineIndex(result);
  return { text: result, fixed, left: left.map((finding) => ({ ...finding, ...position(finding.start) })) };
}
