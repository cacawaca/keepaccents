import { accentsLost } from './compare.js';
import { best, evidence } from './language.js';
import { isAccented, likeCase, lower, reductions } from './letters.js';
import { LISTED, compoundOf, listOf } from './lists.js';
import { proseOf } from './prose.js';
import { lineIndex, tokenize } from './tokens.js';

const IGNORE = /keepaccents:\s*ignore/;
const SURE = 3; // lead over the next language, in natural logs (about 20 : 1)

/** The language a file name promises: "de.json", "app_fr.arb", "docs/es/intro.md", "messages.pt-BR.po". */
export function languageOfPath(file = '') {
  const parts = file.replace(/\\/g, '/').toLowerCase().split('/');
  const name = parts.pop() ?? '';
  const code = `(${KNOWN})(?:[-_][a-z]{2,4})?`;
  return new RegExp(`(?:^|[._-])${code}(?=\\.[a-z.]+$)`).exec(name)?.[1] ?? parts.reverse().map((part) => new RegExp(`^${code}(?:\\.lproj)?$`).exec(part)?.[1]).find(Boolean);
}
// Languages without a list matter too: an unclear line in "ru.json" is not French.
const KNOWN = 'de|es|fr|it|pt|tr|en|nl|da|sv|nb|no|fi|pl|cs|sk|sl|hr|ro|hu|bg|ru|uk|el|lt|lv|et|ca|ja|ko|zh|ar|he|hi|vi|id';

/**
 * Find words that should have accents.
 *
 * @param {string} text  the text to check
 * @param {{ file?: string, old?: string, lang?: string[], swiss?: boolean, ignore?: Iterable<string> }} [options]
 *   old: the text before the change. Then only new lines are checked, and accents that got lost are found in any language.
 * @returns {{ level: 'error'|'warning'|'hint', reason: 'lost'|'spelling', start: number, end: number, line: number, column: number, word: string, expected: string[], language?: string }[]}
 */
export function check(text, { file = '', old, lang = [], swiss = false, ignore = [] } = {}) {
  const position = lineIndex(text);
  const lines = text.split('\n');
  const skipped = new Set([...ignore].map(lower));
  const usable = ({ start, word }) => !skipped.has(lower(word)) && !IGNORE.test(lines[position(start).line - 1]) && !IGNORE.test(lines[position(start).line - 2] ?? '');
  const lost = old === undefined ? [] : accentsLost(proseOf(old, file, { keys: true }), proseOf(text, file, { keys: true })).filter(usable);
  const seen = new Set(lost.map(({ start }) => start));
  const known = old === undefined ? undefined : new Set(old.split('\n').map((line) => line.trim()));
  const added = old === undefined ? () => true : newWords(old, text);
  const rows = rowsOf(text, file, position);
  const languageAt = languagesOf(rows, file, lang);
  const misspelt = spelling(text, { rows, languageAt, lang, swiss, isNew: (line) => !known?.has(lines[line - 1].trim()), position }).filter((finding) => !seen.has(finding.start) && added(finding.word) && usable(finding));
  // "démarré" -> "démarre" may be a correction. It counts as a loss when words that cannot be right are lost with it.
  const certainly = lost.map((finding) => isMistake(finding, languageAt(position(finding.start).line)));
  const damaged = certainly.includes(true);
  return [
    ...lost.map(({ expected, ...rest }, n) => ({ level: certainly[n] || damaged ? 'error' : 'warning', reason: 'lost', ...rest, expected: [expected] })),
    ...misspelt,
  ].map((finding) => ({ ...finding, ...position(finding.start) })).sort((a, b) => a.start - b.start);
}

// Mistakes that were there before are not the fault of this change.
function newWords(old, text) {
  const count = (source) => { const map = new Map(); for (const [word] of source.matchAll(/[\p{L}\p{M}]+/gu)) map.set(word, (map.get(word) ?? 0) + 1); return map; };
  const [before, after] = [count(old), count(text)];
  return (word) => (after.get(word) ?? 0) > (before.get(word) ?? 0);
}

// In Romance languages an accent often makes another form of the same verb, and people correct wrong accents
// ("abstracciónes"). There a loss is certain only when the new spelling is no word. Elsewhere every loss counts.
const ROMANCE = new Set(['es', 'fr', 'it', 'pt']);
function isMistake({ word, expected }, language) {
  if (!ROMANCE.has(language)) return true;
  const right = lower(expected);
  const [plain] = reductions(right);
  const entries = reductions(right).flatMap((spelling) => listOf(language).get(spelling) ?? []);
  if (entries.some((entry) => entry.word === lower(word))) return false; // "démarré" -> "démarre"
  const entry = (listOf(language).get(lower(word)) ?? listOf(language).get(plain))?.find((item) => item.word === right);
  return entry !== undefined && entry.flag !== 'a';
}

// Map: line number -> words
function rowsOf(text, file, position) {
  const rows = new Map();
  for (const token of tokenize(proseOf(text, file, { keys: Boolean(languageOfPath(file)) }))) {
    if (token.code) continue;
    const { line } = position(token.start);
    if (!rows.has(line)) rows.set(line, []);
    rows.get(line).push(token);
  }
  return rows;
}

// Function: line number -> language. The line itself decides, then --lang, the file name, and the rest of the file.
function languagesOf(rows, file, lang) {
  const words = (row) => row.map(({ word }) => word);
  const promised = lang[0] ?? languageOfPath(file);
  const main = promised ?? certain(evidence([...rows.values()].flatMap(words)), 3);
  return (line) => {
    const row = rows.get(line);
    if (!row) return main;
    const found = evidence(words(row));
    if (promised) return certain(found, 3, 2 * SURE) ?? promised;
    return certain(found, 2) ?? (main && main !== 'en' ? main : tellTale(row));
  };
}

function spelling(text, { rows, languageAt, lang, swiss, isNew, position }) {
  const findings = [];
  for (const [line, row] of rows) {
    if (!isNew(line)) continue;
    const language = languageAt(line);
    if (!LISTED.includes(language) || (lang.length && !lang.includes(language))) continue;
    const found = row.map((token, at) => judge(token, at, row, language, text)).filter(Boolean);
    const isName = ({ start, level, word }) => level === 'error' && language !== 'de' && word[0] !== lower(word)[0] && /[\p{L}\p{N},;)][^\p{L}\p{N}.!?:\n]*$/u.test(text.slice(Math.max(0, start - 20), start));
    const alone = !found.some((finding) => finding.level === 'error' && !isName(finding));
    findings.push(...found.map((finding) => (alone && isName(finding) ? { ...finding, level: 'warning' } : finding)));
  }
  // Swiss texts write "Strasse". Where "ß" is in use, or umlauts are missing too, it is a mistake.
  const eszett = !swiss && (/ß/.test(text) || findings.some(({ level, flag, language }) => level === 'error' && flag !== 's' && language === 'de'));
  const damaged = new Set(findings.filter(({ level, flag }) => level === 'error' && flag !== 's').map(({ start }) => position(start).line));
  return findings.flatMap(({ flag, ...finding }) => {
    if (flag === 's') return eszett ? [{ ...finding, level: /ß/.test(text) ? 'error' : 'warning' }] : [];
    return finding.level !== 'hint' || damaged.has(position(finding.start).line) ? [finding] : [];
  });
}

function certain(found, hits, sure = SURE) {
  const { language, lead, hits: n } = best(found);
  return n >= hits && lead >= sure ? language : undefined;
}

// "Datei loeschen": too short to recognise the language, but no other language has such a word.
function tellTale(row) {
  const own = LISTED.filter((language) => row.some(({ word }) => word.length >= 6 && listOf(language).get(lower(word))?.some(({ flag, english }) => flag === 'E' && !english)));
  return own.length === 1 ? own[0] : undefined;
}

const LEVEL = { E: 'error', l: 'error', s: 'error', W: 'warning', a: 'hint' };

function judge(token, at, row, language, text) {
  const { word, start, end } = token;
  if (isAccented(word) || (word.length > 1 && word === word.toUpperCase())) return undefined;
  if (language === 'it' && /^['’]/.test(text.slice(end))) return undefined; // "perche'" is an old habit, and "l'" is no word
  const entries = listOf(language).get(lower(word));
  if (!entries) {
    const compound = language === 'de' && compoundOf(lower(word));
    // A leftover "ue" may be right ("Steuer") or not, so the correction is not certain.
    return compound ? { reason: 'spelling', level: /[aou]e/.test(compound) ? 'warning' : 'error', start, end, word, expected: [likeCase(compound, word)], language } : undefined;
  }
  const capital = word[0] !== lower(word)[0];
  const weak = ({ word: right, flag }) => capital && (flag === 'l' // "Uber" may be the company
    || (language === 'fr' && !isAccented(right.slice(1)))); // French capitals may go without their accent: "Etat"
  const usable = entries.map((entry) => (weak(entry) ? { ...entry, flag: 'a' } : entry));
  const doubtful = usable.some(({ english }) => english) && !amongOwnWords(at, row, language, text);
  const flag = doubtful ? 'a' : ['a', 'W', 's', 'l', 'E'].find((name) => usable.some((entry) => entry.flag === name));
  return { reason: 'spelling', level: LEVEL[flag], flag, start, end, word: text.slice(start, end), expected: usable.map((entry) => likeCase(entry.word, word, language)), language };
}

// "version" is wrong in "la version" and right in "Chrome version 80": the word before or after must be Spanish.
function amongOwnWords(at, row, language, text) {
  return [[row[at - 1], row[at]], [row[at], row[at + 1]]].some(([left, right]) => {
    if (!left || !right || !/^[^\p{L}\d.!?]{1,3}$/u.test(text.slice(left.end, right.start))) return false;
    const { scores } = evidence([(left === row[at] ? right : left).word]);
    return scores[language] - scores.en >= 2;
  });
}
