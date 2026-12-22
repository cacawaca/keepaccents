import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accentsLost, lostAccents } from '../src/index.js';
import { likeCase, reductions } from '../src/letters.js';

const lost = (before, after) => accentsLost(before, after).map(({ word, expected }) => `${word}>${expected}`);

test('lostAccents: the same letters, fewer accents', () => {
  for (const [word, reduced] of [['für', 'fur'], ['für', 'fuer'], ['Straße', 'Strasse'], ['größere', 'groessere'], ['größere', 'grössere'], ['años', 'anos'], ['años', 'anios'], ['İstanbul', 'Istanbul'], ['ılık', 'ilik'], ['été', 'eté'], ['cœur', 'coeur'], ['żółć', 'zolc'], ['blåbær', 'blaabaer'], ['Đà', 'Da'], ['fu\u0308r', 'fur']]) assert.equal(lostAccents(word, reduced), true, `${word} ${reduced}`);
  for (const [word, other] of [['für', 'für'], ['fu\u0308r', 'für'], ['fur', 'für'], ['für', 'vor'], ['été', 'êté'], ['für', 'fure'], ['Straße', 'Strase'], ['был', 'бил'], ['й', 'и'], ['neue', 'neü']]) assert.equal(lostAccents(word, other), false, `${word} ${other}`);
});

test('the cases from the bug reports', () => {
  assert.deepEqual(lost('Die Verzögerung führt zu größeren Ausfällen.', 'Die Verzoegerung fuhrt zu groesseren Ausfallen.'), ['Verzoegerung>Verzögerung', 'fuhrt>führt', 'groesseren>größeren', 'Ausfallen>Ausfällen']);
  assert.deepEqual(lost("'PWA (Progressive Web App) özellikleri kapsamlı şekilde geliştirildi'", "'PWA (Progressive Web App) ozellikleri kapsamli sekilde gelistirildi'"), ['ozellikleri>özellikleri', 'kapsamli>kapsamlı', 'sekilde>şekilde', 'gelistirildi>geliştirildi']);
  assert.deepEqual(lost("Permettre l'accès au réseau", 'Permettre l acces au reseau'), ['acces>accès', 'reseau>réseau']);
  assert.deepEqual(lost('Mám příliš žluťoučký kůň', 'Mam prilis zlutoucky kun'), ['Mam>Mám', 'prilis>příliš', 'zlutoucky>žluťoučký', 'kun>kůň']);
  assert.deepEqual(lost('för', 'for'), ['for>för']);
});

test('a word is found in a sentence that was changed around it, and when only one of several copies is damaged', () => {
  assert.deepEqual(lost('Er hat die Prüfung geschafft, und das für alle.', 'Neu: Er hat seine Prufung geschafft, wirklich. Und das fur alle.'), ['Prufung>Prüfung', 'fur>für']);
  assert.deepEqual(lost('Eins für dich.\nZwei für mich.', 'Eins für dich.\nZwei fur mich.'), ['fur>für']);
  assert.deepEqual(lost('a für b. c für d.', 'a für b. c fur d. e für f.'), ['fur>für']);
});

test('moved, removed, added, renamed and replaced words are no loss', () => {
  for (const [before, after] of [
    ['Le café est prêt. Autre phrase.', 'Autre phrase. Le café est prêt.'],
    ['eins größer\nzwei schöner', 'zwei schöner\neins größer'],
    ['Die Lösung steht hier', 'Hier steht nichts mehr'],
    ['que está aquí ahora mismo', 'y que esta función nueva existe'],
    ['Das schöne Haus steht hier', 'Das schon gebaute Haus steht hier'],
    ['la casa está vacía', 'por esta casa de campo'],
    ['Der Fluß', 'Der Strom'], ['Größe ändern', 'Breite ändern'],
    ['siehe /über-uns/seite', 'siehe /ueber-uns/seite'], ['Name: größe', 'Name: groesse_px'],
    ['fu\u0308r alle', 'für alle'], ['fur alle', 'für alle'], ['fur alle', 'fur alle hier'], ['', 'fur'], ['für', ''],
  ]) assert.deepEqual(lost(before, after), [], `${before} => ${after}`);
});

test('any text: stripping all accents is found, and an unchanged or shuffled text gives nothing', () => {
  const words = 'über für café año señor città perché ação está więc żółty příliš şeker ılık größe naïve cœur åben øre'.split(' ');
  const plain = 'one two three four five six seven eight nine ten eleven twelve'.split(' ');
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let round = 0; round < 200; round++) {
    const text = Array.from({ length: 5 + random(40) }, () => (random(3) ? plain[random(plain.length)] : words[random(words.length)]));
    const joined = text.join(' ');
    assert.deepEqual(accentsLost(joined, joined), []);
    assert.deepEqual(accentsLost(joined, [...text].reverse().join(' ')), []);
    const style = random(2);
    const damaged = text.map((word) => (words.includes(word) ? reductions(word)[style] ?? reductions(word)[0] : word));
    assert.deepEqual(accentsLost(joined, damaged.join(' ')).map(({ expected }) => expected), text.filter((word) => words.includes(word)));
  }
});

test('likeCase', () => {
  assert.deepEqual([likeCase('über', 'Ueber'), likeCase('über', 'ueber'), likeCase('straße', 'STRASSE')], ['Über', 'über', 'STRAẞE']);
});
