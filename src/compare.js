import { isAccented, likeCase, lostAccents, lower, skeleton } from './letters.js';
import { tokenize } from './tokens.js';

const REACH = 3;

/**
 * Words of the old text that come back in the new text without (some of) their accents.
 * A word counts as "the same word" when it stands in the same surroundings, so moved text, renamed things and
 * real replacements are left alone. Needs no dictionary and works for every language with Latin letters.
 *
 * @returns {{ start: number, end: number, word: string, expected: string }[]} positions in the new text
 */
export function accentsLost(oldText, newText) {
  const before = tokenize(oldText);
  const after = tokenize(newText);
  const oldWords = new Map(); // skeleton -> accented tokens of the old text
  before.forEach((token, at) => {
    token.key = skeleton(token.word);
    if (!isAccented(token.word)) return;
    if (!oldWords.has(token.key)) oldWords.set(token.key, []);
    oldWords.get(token.key).push(at);
  });
  if (!oldWords.size) return [];
  after.forEach((token) => { token.key = skeleton(token.word); });

  // How often each word stands between the same neighbours, old minus new.
  const balance = new Map();
  const place = (list, at) => `${/İ/.test(list[at].word) ? 'İ' : ''}${lower(list[at].word)}|${list[at - 1]?.key ?? ''}|${list[at + 1]?.key ?? ''}`;
  before.forEach((_, at) => balance.set(place(before, at), (balance.get(place(before, at)) ?? 0) + 1));
  after.forEach((_, at) => balance.set(place(after, at), (balance.get(place(after, at)) ?? 0) - 1));

  const lost = [];
  const taken = new Set();
  after.forEach((token, at) => {
    if (token.code || token.word.length < 2 && !/^[aou]$/i.test(token.word)) return;
    if ((balance.get(place(after, at)) ?? 0) >= 0) return; // stood here before, exactly like this
    const candidates = candidatesFor(token, oldWords).filter((from) => !taken.has(from) && lostAccents(before[from].word, token.word) && (balance.get(place(before, from)) ?? 0) > 0);
    const from = candidates.map((candidate) => [candidate, closeness(before, candidate, after, at)]).filter(([, score]) => score > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (from === undefined) return;
    taken.add(from);
    lost.push({ start: token.start, end: token.end, word: token.word, expected: likeCase(before[from].word.normalize('NFC'), token.word) });
  });
  return lost;
}

function candidatesFor(token, oldWords) {
  const same = oldWords.get(token.key) ?? [];
  // "anios" for "años", "vaere" for "være": the key alone does not bring these together.
  if (!/ni|dj|th/i.test(token.word)) return same;
  return [...same, ...(oldWords.get(skeleton(token.word.replace(/ni/gi, 'n').replace(/dj/gi, 'd').replace(/th/gi, 'þ'))) ?? [])];
}

// 0: another place. Both neighbours the same, or one neighbour and half of the words around.
function closeness(a, i, b, j) {
  const left = a[i - 1]?.key === b[j - 1]?.key;
  const right = a[i + 1]?.key === b[j + 1]?.key;
  if (left && right) return 3;
  if (!left && !right) return 0;
  const near = (list, at) => list.slice(Math.max(0, at - REACH), at).concat(list.slice(at + 1, at + 1 + REACH)).map(({ key }) => key);
  const [x, y] = [near(a, i), near(b, j)];
  const shared = x.filter((key) => { const n = y.indexOf(key); if (n < 0) return false; y.splice(n, 1); return true; }).length;
  const share = shared / Math.max(1, Math.max(x.length, near(b, j).length));
  return share >= 0.5 ? 1 + share : 0;
}
