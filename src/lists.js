import { existsSync, readFileSync } from 'node:fs';
import { reductions } from './letters.js';

const cache = new Map();
const fileOf = (language) => new URL(`../data/${language}.txt`, import.meta.url);

/** Languages with a word list. Lost accents (layer A) are found in any language. */
export const LISTED = ['de', 'es', 'fr', 'it', 'pt', 'tr'].filter((language) => existsSync(fileOf(language)));

/** Map: plain spelling -> [{ word, flag, english }]. See scripts/build-lists.js for the flags. */
export function listOf(language) {
  if (!cache.has(language)) {
    const list = new Map();
    for (const line of readFileSync(fileOf(language), 'utf8').split(/\r?\n/)) {
      if (!line) continue;
      const [word, flags = ''] = line.split(' ');
      const styles = flags.match(/[a-zEW-]x?/g) ?? [];
      reductions(word).forEach((plain, style) => {
        const [flag, english] = styles[style] ?? 'E';
        if (flag === '-') return;
        if (!list.has(plain)) list.set(plain, []);
        list.get(plain).push({ word, flag, english: Boolean(english) });
      });
    }
    cache.set(language, list);
  }
  return cache.get(language);
}

// Parts that ordinary words contain: "intellek|tuelle", "tet|raedern", "geheimtuer|isch".
const NOT_A_PART = /^(?:tuell|raeder|geheimtuer|baerin)/;

/**
 * German builds new words all the time, so most compounds are in no list: "weltraumbehoerde" -> "weltraumbehörde".
 * Only for the two-letter spelling; without it ("abwanderung" / "änderung") such a guess is often wrong.
 */
export function compoundOf(plain) {
  if (plain.length < 9 || !/ae|oe|ue/.test(plain)) return undefined;
  const list = listOf('de');
  for (let size = plain.length - 1; size >= 6; size--) {
    for (const at of [plain.length - size, 0]) {
      const part = plain.slice(at, at + size);
      const entries = list.get(part);
      if (!/ae|oe|ue/.test(part) || entries?.length !== 1 || entries[0].flag !== 'E' || NOT_A_PART.test(part)) continue;
      const rest = at ? plain.slice(0, at) : plain.slice(size);
      const other = list.get(rest)?.[0]?.flag === 'E' && list.get(rest).length === 1 ? list.get(rest)[0].word : compoundOf(rest) ?? rest;
      return at ? other + entries[0].word : entries[0].word + other;
    }
  }
  return undefined;
}
