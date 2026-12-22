import { readFileSync } from 'node:fs';
import { lower, reductions } from './letters.js';

let table; // word or its reduced spelling -> { language: frequency }
const FLOOR = 20; // millionths; what a language gets for a word that is not among its frequent ones

function load() {
  if (table) return table;
  table = new Map();
  const profiles = JSON.parse(readFileSync(new URL('../data/languages.json', import.meta.url), 'utf8'));
  for (const [language, words] of Object.entries(profiles)) {
    for (const [word, frequency] of Object.entries(words)) {
      for (const spelling of new Set([word, ...reductions(word)])) {
        if (!table.has(spelling)) table.set(spelling, {});
        const entry = table.get(spelling);
        entry[language] = Math.max(entry[language] ?? 0, frequency);
      }
    }
  }
  table.languages = Object.keys(profiles);
  return table;
}

export const languages = () => load().languages;

/** Evidence for each language from its frequent words, accents or not: { scores: { de: 12.3 }, hits } in natural logs. */
export function evidence(words) {
  const known = load();
  const scores = Object.fromEntries(known.languages.map((language) => [language, 0]));
  let hits = 0;
  for (const word of words) {
    const entry = known.get(lower(word));
    if (!entry) continue;
    hits++;
    for (const language of known.languages) scores[language] += Math.log(Math.max(entry[language] ?? 0, FLOOR));
  }
  return { scores, hits };
}

/** The best language and its lead over the next one. */
export function best({ scores, hits }) {
  const [first, second] = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  return { language: hits ? first[0] : undefined, lead: hits ? first[1] - second[1] : 0, hits };
}
