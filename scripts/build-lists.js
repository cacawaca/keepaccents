#!/usr/bin/env node
// Builds data/<language>.txt and data/languages.json from openly licensed texts (see NOTICE).
//   node scripts/build-lists.js <folder for downloads> [de es fr ...]
// Missing sources are downloaded into that folder (about 1.1 GB for all languages).
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { formsOf, lower, reductions } from '../src/letters.js';

const VOICE = 'https://raw.githubusercontent.com/common-voice/common-voice/main/server/data';
const CODE = 'https://raw.githubusercontent.com/microsoft/vscode-loc/main/i18n/vscode-language-pack';
const GERMAN = 'https://raw.githubusercontent.com/enz/german-wordlist/master/words';

const EUROPARL = 'https://object.pouta.csc.fi/OPUS-Europarl/v8/mono';

const LANGUAGES = {
  de: { letters: 'äöüß', voice: ['de/wiki.de.txt', 'de/sentence-collector.txt'], code: 'de' },
  es: { letters: 'áéíóúüñ', voice: ['es/wiki.es.txt', 'es/sentence-collector.txt'], code: 'es', europarl: 'es' },
  fr: { letters: 'àâæçéèêëîïôœùûüÿ', voice: ['fr/wiki-1.fr.txt', 'fr/wiki-2.fr.txt', 'fr/sentence-collector.txt'], code: 'fr', europarl: 'fr' },
  it: { letters: 'àèéìíòóù', voice: ['it/wiki.it.txt', 'it/sentence-collector.txt'], code: 'it', europarl: 'it' },
  pt: { letters: 'áâãàçéêíóôõúü', voice: ['pt/sentence-collector.txt'], code: 'pt-BR', europarl: 'pt' },
  tr: { letters: 'çğıöşü', voice: ['tr/wiki.tr.txt', 'tr/sentence-collector.txt'], code: 'tr' },
  // No lists for these, only what is needed to recognise the language. Polish, Czech and Swedish were tried: too
  // many correct words were reported.
  pl: { voice: ['pl/selected-europarl-v7-pl.txt', 'pl/sentence-collector.txt'], code: 'pl' },
  cs: { voice: ['cs/wiki.cs.txt', 'cs/europarl-v7-cs.txt', 'cs/sentence-collector.txt'], code: 'cs' },
  sv: { voice: ['sv-SE/sentence-collector.txt'] },
  nl: { voice: ['nl/sentence-collector.txt'] }, // no list, only to recognise the language
  da: { voice: ['da/sentence-collector.txt'] },
  en: { letters: '', voice: ['en/wiki.en.txt', 'en/sentence-collector.txt'] },
};

// The plain spelling is a word of its own although the texts hardly show it. Such words become warnings at most.
const ALSO_WORDS = {
  de: 'masse massen busse bussen',
  es: 'ano anos mas aun cana canas cuna cunas mana manas pena penas una unas sonar sono suena sueno suenos sonador campana campanas montana pina tina mono monos canon canones cano canos dona donas sena senas ordeno papa papas mama mamas sabana sabanas cortes marques ingles intimo intima hacia lio varia varias danos tenia tenias servia sera seria serias frio rio ensena ensenas ensenan ensenar ensenado cunado cunada lena solido solida solidos solidas pagina paginas mascara mascaras auditoria auditorias microscopia electrolisis nausea nauseas capitulo capitulas titulo titulos formula formulas futbol calculo calculos vinculo vinculos estimulo estimulos modulo modulos circulo circulos articulo articulos vehiculo vehiculos',
  pt: 'ira deem veem leem creem forca forcas sera secretaria secretarias mas ate pais avo avos coco cocos esta nos',
  it: 'gia meta',
  fr: 'tache taches tacher cote cotes foret forets mur murs mure jeune jeunes du sur sure sures cru crue notre votre pecheur peche acre colon gene genes mat pale role roder faite chasse chasses pate pates halo age ages retro scenario scenarios referendum referendums cafeteria oeuvre oeuvres coeur coeurs soeur soeurs oeil voeux noeud noeuds',
};

// Missing in the sources, which leave out words next to numbers ("40-jährige").
const ALWAYS = { de: 'jährig jährige jährigen jähriger jähriges jährigem' };

// English words of software texts that the English sources hardly show.
const ENGLISH = 'util coercion revision decode decoder increment schemas preemption depend delimiter modifies declarative executables configures hexadecimal completer precedent repetitions latin'.split(' ');
const LOANS = { de: 'handler handlers handlern' }; // German programmers write these; "Händler" is somebody else

// Known as a name with a capital letter.
const NAMES = { de: 'uber gross weiss' };

/* ---------- the plain spelling as a regular form of another word ---------- */
const spanishVerb = (stem, has) => has(`${stem}ar`) || (/qu$/.test(stem) && has(`${stem.slice(0, -2)}car`)) || (/gu$/.test(stem) && has(`${stem}ar`.replace(/guar$/, 'gar'))) || (/c$/.test(stem) && has(`${stem.slice(0, -1)}zar`));
const accents = (word) => [...word].filter((letter) => formsOf(letter).length).length;
const RULES = {
  es(word, plain, has) {
    const single = accents(word) === 1; // "diseñó" is not in this group: "diseno" lost two
    if (single && /[^i]ó$/.test(word)) return true; // habló / hablo
    if (single && /ar(?:á|án|ás)$/.test(word)) return true; // hablará / hablara
    if (/[íú](?:[aoe]|[ae][ns])$/.test(word)) return false; // envía: "envia" is no word
    const m = /^(.+?)(?:[oae]|[ae][sn])$/.exec(plain);
    return Boolean(m && spanishVerb(m[1], has)); // número / numero, from numerar
  },
  fr(word, plain, has) {
    if ([...word].every((letter) => !formsOf(letter).length || /[îû]/.test(letter))) return true; // "boite" is right since 1990
    const m = /^(.+)és?$/.exec(word);
    return Boolean(m && !/[éèêàâîôûç]/.test(m[1]) && has(`${m[1]}er`)); // validé / valide
  },
  pt(word, plain, has) {
    if (accents(word) === 1 && /(?:[aeio]r(?:á|ás)|ámos)$/.test(word)) return true; // mostrará / mostrara, falámos / falamos
    const m = /^(.+?)(?:[oae]|[ae]s|[ae]m)$/.exec(plain);
    return Boolean(m && spanishVerb(m[1], has)); // início / inicio, from iniciar
  },
  it: (word, plain, has) => accents(word) === 1 && /[òì]$/.test(word) && has(`${word.slice(0, -1)}${word.endsWith('ò') ? 'are' : 'ire'}`), // parlò / parlo, riempì / riempi
};

async function fetchTo(url, file) {
  if (existsSync(file)) return;
  console.log(`downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(`${file}.part`));
  renameSync(`${file}.part`, file);
}

// Map(lower-case word -> [times written in lower case, times with a capital first letter])
async function count(folder, { voice, code, europarl }) {
  const words = new Map();
  const add = (text) => {
    for (const [word] of text.normalize('NFC').matchAll(/[\p{L}\p{M}]+/gu)) {
      const key = lower(word);
      const capital = word[0] !== key[0];
      if (capital && word.length > 1 && word === word.toUpperCase()) continue;
      let entry = words.get(key);
      if (!entry) words.set(key, (entry = [0, 0]));
      entry[capital ? 1 : 0]++;
    }
  };
  for (const path of voice) {
    const file = join(folder, path.replace('/', '__'));
    await fetchTo(`${VOICE}/${path}`, file);
    for await (const line of createInterface({ input: createReadStream(file, 'utf8') })) add(line);
  }
  if (europarl) {
    const file = join(folder, `europarl.${europarl}.txt.gz`);
    await fetchTo(`${EUROPARL}/${europarl}.txt.gz`, file);
    let left = 800000; // sentences; more only costs time
    const source = createReadStream(file);
    for await (const line of createInterface({ input: source.pipe(createGunzip()) })) { if (!left--) break; add(line); }
    source.destroy();
  }
  if (code) {
    const file = join(folder, `vscode.${code}.json`);
    await fetchTo(`${CODE}-${code}/translations/main.i18n.json`, file);
    for (const messages of Object.values(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).contents)) for (const text of Object.values(messages)) add(text.replace(/&&/g, ''));
  }
  words.total = [...words.values()].reduce((n, [a, b]) => n + a + b, 0);
  return words;
}

/**
 * One line per word that needs its accents: "word", or "word flags". The first flag is about the spelling with the
 * accents dropped, the second about the two-letter spelling (ae, ss), if that differs:
 *   E  the plain spelling is no word: error          W  a rare word or a name: warning
 *   l  like E, but only in lower case ("uber", not "Uber")   s  like E, but right in Switzerland ("Strasse")
 *   a  both are common words: only a hint in a text that has lost its accents   -  not reported
 * An "x" after a flag: the plain spelling is an English word too. No flags means E for both.
 */
function build(language, words, { lexicon, english }) {
  const { letters } = LANGUAGES[language];
  const allowed = new RegExp(`^[a-z${letters}]+$`);
  const accented = new RegExp(`[${letters}]`);
  const also = new Set((ALSO_WORDS[language] ?? '').split(' '));
  const get = (word) => words.get(word) ?? [0, 0];
  const sum = (word) => get(word)[0] + get(word)[1];
  let groups = new Map();
  // Written often enough, and not itself a word that lost its accent ("disenar").
  const has = (word) => sum(word) >= 3 && sum(word) > 0.02 * (groups.get(word) ?? []).reduce((n, other) => n + sum(other), 0);
  const candidates = [...new Set([...words.keys(), ...(lexicon ?? [])])].filter((word) => allowed.test(word) && accented.test(word) && sum(word) >= (lexicon?.has(word) ? 1 : lexicon ? 20 : 3));
  const group = () => {
    groups = new Map();
    for (const word of candidates) for (const plain of reductions(word)) groups.set(plain, [...(groups.get(plain) ?? []), word]);
  };
  group(); // "eleve" may stand for "élève" or "élevé": judge the plain spelling against all of them together.
  const more = { fr: () => participles(candidates, has), pt: () => twins(candidates) }[language]?.() ?? [];
  const added = new Set(more.filter((word) => !words.has(word) || sum(word) < 3));
  const unsure = new Set(more);
  candidates.push(...[...added].filter((word) => !candidates.includes(word)));
  group();
  const verdicts = new Map([...groups].map(([plain, group]) => [plain, judge(plain, group)]));

  function judge(plain, group) {
    const small = group.reduce((n, word) => n + get(word)[0], 0);
    const big = group.reduce((n, word) => n + get(word)[1], 0);
    const [plainSmall, plainBig] = get(plain);
    const total = small + big;
    const share = (plainSmall + plainBig) / (plainSmall + plainBig + total);
    const common = share < 0.8 && total >= 100 ? 'a' : '-';
    const isWord = lexicon?.has(plain) || also.has(plain) || group.some((word) => RULES[language]?.(word, plain, has));
    if (plain.length < 3 && (total < 1000 || share > 0.001)) return common;
    if (isWord) return total >= 20 && share <= 0.01 ? 'W' : common;
    if (NAMES[language]?.split(' ').includes(plain)) return 'l';
    if (language === 'de' && share <= 0.3 && group.every((word) => lexicon.has(word) && !/[äöü]/.test(word))) return 's';
    if (lexicon ? !group.some((word) => lexicon.has(word)) : small === 0) return total >= 20 && share <= 0.01 ? 'W' : '-'; // names
    if (small < big / 5) return share <= 0.01 ? 'E' : share <= 0.03 ? 'W' : common; // German nouns
    const lowShare = plainSmall / (plainSmall + small);
    if (lowShare > 0.01) return lowShare <= 0.03 ? 'W' : common;
    return plainBig > 1 && plainBig / (plainBig + big) > 0.02 ? 'l' : 'E';
  }

  const perMillion = (list, n) => (n / list.total) * 1e6;
  const lines = [];
  for (const word of candidates) {
    const code = reductions(word).map((plain) => {
      if (!unsure.has(word) && sum(word) < 0.005 * Math.max(...groups.get(plain).map(sum))) return '-';
      const [a, b] = english.get(plain) ?? [0, 0];
      const flag = LOANS[language]?.split(' ').includes(plain) ? '-' : verdicts.get(plain);
      if (ENGLISH.includes(plain) && flag !== '-') return `${flag}x`;
      const [here, there] = [perMillion(words, sum(word)), perMillion(english, a + b)];
      // "fur" is English too, but in a German text it is nearly always "für".
      if (a < 20 || a < b / 20 || (there * 10 < here && (here > 1000 || there < 1))) return flag;
      return `${there > here * 3 && flag !== '-' ? 'a' : flag}x`; // "gate" in a French text is the English word, not "gâté"
    }).join('');
    if (/^-+$/.test(code)) continue;
    lines.push(/^E+$/.test(code) ? word : `${word} ${code}`);
  }
  for (const word of ALWAYS[language]?.split(' ') ?? []) if (!candidates.includes(word)) lines.push(word);
  // Spellings of one plain word stand together, the most frequent first.
  const place = (line) => { const [word] = line.split(' '); return [reductions(word)[0], -sum(word), word]; };
  return lines.map((line) => [place(line), line]).sort(([a], [b]) => { const n = a.findIndex((value, i) => value !== b[i]); return a[n] < b[n] ? -1 : 1; }).map(([, line]) => line);
}

// "telephone" is "téléphone" or "téléphoné", even if the texts show only one of them.
const participles = (candidates, has) => [...new Set(candidates.flatMap((word) => {
  const m = /^(.+)e(s?)$/.exec(word);
  if (!m) return [];
  const stem = [m[1], m[1].replace(/è(?=[^aeiouy]+$)/, 'é')].find((text) => has(`${text}er`));
  return stem ? [`${stem}é${m[2]}`] : [];
}))];

// "polêmica" in Brazil is "polémica" in Portugal.
const TWIN = /[éêóô](?=[mn](?!ci))|(?<=^(?:comit|beb|guich|pur|croch|bid|metr|jud))[éêóô](?=s?$)/;
const twins = (candidates) => candidates.filter((word) => TWIN.test(word)).map((word) => word.replace(TWIN, (letter) => ({ é: 'ê', ê: 'é', ó: 'ô', ô: 'ó' })[letter]));

// The most frequent words of each language, for telling languages apart, in millionths.
function profile(words) {
  let total = 0;
  for (const [a, b] of words.values()) total += a + b;
  return Object.fromEntries([...words].map(([word, [a, b]]) => [word, Math.round(((a + b) / total) * 1e6)]).sort((a, b) => b[1] - a[1]).slice(0, 300));
}

const [folder, ...only] = process.argv.slice(2);
if (!folder) { console.error('Usage: node scripts/build-lists.js <folder for downloads> [languages]'); process.exit(2); }
mkdirSync(folder, { recursive: true });
const data = new URL('../data/', import.meta.url);
await fetchTo(GERMAN, join(folder, 'german-words.txt'));
const german = new Set(readFileSync(join(folder, 'german-words.txt'), 'utf8').split(/\r?\n/).map(lower));
const english = await count(folder, LANGUAGES.en);
const profileFile = new URL('languages.json', data);
const profiles = existsSync(profileFile) ? JSON.parse(readFileSync(profileFile, 'utf8')) : {};
profiles.en = profile(english);
for (const language of only.length ? only : Object.keys(LANGUAGES).filter((name) => name !== 'en')) {
  const words = await count(folder, LANGUAGES[language]);
  profiles[language] = profile(words);
  if (!LANGUAGES[language].letters) continue;
  const lines = build(language, words, { english, lexicon: language === 'de' ? german : undefined });
  writeFileSync(new URL(`${language}.txt`, data), `${lines.join('\n')}\n`);
  console.log(`${language}: ${lines.length} words, ${lines.filter((line) => !/ .*[Wa-]/.test(line)).length} always errors`);
}
writeFileSync(profileFile, `{\n${Object.keys(profiles).sort().map((name) => `  "${name}": ${JSON.stringify(profiles[name])}`).join(',\n')}\n}\n`);
