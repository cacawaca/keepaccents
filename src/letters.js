// How an accented letter looks after a careless writer (or model) has reduced it to ASCII. The first form is the plain
// base letter, the others are the usual two-letter spellings. Letters not listed here lose their mark ("é" -> "e").
const FORMS = {
  ä: ['a', 'ae'], ö: ['o', 'oe'], ü: ['u', 'ue'], ß: ['ss'], å: ['a', 'aa'], æ: ['a', 'ae'], ø: ['o', 'oe'], œ: ['oe', 'o'],
  ñ: ['n', 'ni'], ł: ['l'], đ: ['d', 'dj'], ð: ['d'], þ: ['th'], ı: ['i'], ħ: ['h'], ŧ: ['t'], ŋ: ['n'], ə: ['e'],
};
const cache = new Map();

/** ASCII spellings of one lower-case letter; empty when the letter has no accent or is not Latin. */
export function formsOf(letter) {
  let forms = cache.get(letter);
  if (!forms) {
    const base = letter.normalize('NFD').replace(/\p{M}/gu, '');
    forms = FORMS[letter] ?? (base !== letter && /^[a-z]$/.test(base) ? [base] : []);
    cache.set(letter, forms);
  }
  return forms;
}

// "İ".toLowerCase() is an "i" with a combining dot, which NFC cannot join.
export const lower = (word) => word.normalize('NFC').replace(/İ/g, 'i').toLowerCase();
export const isAccented = (word) => { for (const letter of lower(word)) if (formsOf(letter).length) return true; return /İ/.test(word); };

/** True when `reduced` is `word` with one or more accents lost and no other letter changed. */
export function lostAccents(word, reduced) {
  if (!isAccented(word)) return false;
  const from = [...(/İ/.test(word) ? word.replace(/İ/g, 'I') : word).normalize('NFC').toLowerCase()];
  const to = lower(reduced);
  const match = (i, at, lost) => {
    if (i === from.length) return at === to.length && lost;
    if (to[at] === from[i] && match(i + 1, at + 1, lost)) return true;
    return formsOf(from[i]).some((form) => to.startsWith(form, at) && match(i + 1, at + form.length, true));
  };
  return match(0, 0, /İ/.test(word) && !/İ/.test(reduced));
}

/** Fully reduced spellings of a word, in the two styles people use: ["konnen", "koennen"]. */
export function reductions(word) {
  const letters = [...lower(word)];
  const style = (pick) => letters.map((letter) => { const forms = formsOf(letter); return forms.length ? pick(forms) : letter; }).join('');
  return [...new Set([style((forms) => forms[0]), style((forms) => forms.at(-1))])];
}

/** Same key for all spellings of a word, for lining texts up. Different words may share a key. */
export function skeleton(word) {
  let key = '';
  for (const letter of lower(word)) key += formsOf(letter)[0] ?? letter;
  return key.replace(/ae|aa/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/ss/g, 's');
}

/** Give `word` the upper and lower case of `model`: ("über", "Ueber") -> "Über". In Turkish the capital of "i" is "İ". */
export function likeCase(word, model, language) {
  if (model.length > 1 && model === model.toUpperCase()) return word.replace(/ß/g, 'ẞ').toUpperCase();
  return /^\p{Lu}/u.test(model) ? word[0].toLocaleUpperCase(language) + word.slice(1) : word;
}
