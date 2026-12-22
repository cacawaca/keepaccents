import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LISTED, check, fix, languageOfPath, lostAccents } from '../src/index.js';
import { isAccented } from '../src/letters.js';
import { compoundOf, listOf } from '../src/lists.js';

const found = (text, options) => check(text, options).map(({ level, word, expected }) => `${level[0]} ${word}>${expected.join('/')}`);
const errors = (text, options) => check(text, options).filter(({ level }) => level === 'error').map(({ word }) => word).join(' ');

test('German, both spellings', () => {
  assert.deepEqual(found('Die Loesung fur das Problem ist, die Datei zu loeschen und zu pruefen.'), ['e Loesung>Lösung', 'e fur>für', 'e loeschen>löschen', 'e pruefen>prüfen']);
  assert.equal(errors('Verzogerung und Losungen fuer den Benutzer, spater kommt der Hoechste-Prio-Check.'), 'Verzogerung fuer spater Hoechste');
  assert.deepEqual(found('Die Weltraumbehoerde plant eine Mehrwertsteuererhoehung fuer alle.').slice(0, 1), ['e Weltraumbehoerde>Weltraumbehörde']);
});

test('Spanish and French', () => {
  assert.equal(errors('La configuracion de la aplicacion tambien tiene una accion y un diseno para los usuarios.'), 'configuracion aplicacion tambien accion diseno');
  assert.equal(errors('Le reseau a ete coupe avec succes, et la securite du systeme est la.'), 'reseau ete succes securite systeme');
  assert.deepEqual(found('Hace 7 anos que la empresa tiene una pagina en la red.'), ['w anos>años', 'w pagina>página']);
  assert.deepEqual(found('Los espanioles tienen muchos anios de experiencia en el pais.').filter((line) => line.startsWith('e')), ['e espanioles>españoles', 'e anios>años', 'e pais>país']);
});

test('correct text, other languages, names and words that exist both ways give no error', () => {
  for (const text of [
    'Die Masse der Burger wurde schon gezählt, und Goethe trank mit Uber-Fahrern einen Kaffee in neuer aktueller Runde.',
    'Eventuelle intellektuelle Steuererklärungen der neuen Bauern, zuerst die Poesie der Statue.',
    'La publica en su cuenta y el practico que hablo de esta función. Chrome version 80 está aquí para los usuarios.',
    'Il cree des regles? Non : la ou il va, il a du temps.'.replace('cree des regles', 'aime les pommes'),
    'The menu version of this session is for the user in a fur coat, and the region has no decision on the reference.',
    'Het menu voor de gebruiker is niet van de server, en de versie is over een uur klaar.',
    'La versione del menu non è disponibile per questa regione, ma il sistema di sicurezza è attivo.',
    'FUER GROESSE STRASSE', '',
  ]) assert.equal(errors(text), '', text);
});

test('a capital inside a sentence may be a name, unless the line is damaged elsewhere', () => {
  assert.deepEqual(found("Hier, le ministre Fache a parlé de la situation à l'Assemblée."), ['w Fache>Fâche/Fâché']);
  assert.deepEqual(found('El ministerio de Educacion está en la ciudad.'), ['w Educacion>Educación']);
  assert.equal(errors('Educacion para todos los que están en la ciudad.'), 'Educacion');
  assert.equal(errors('El ministerio de Educacion y su aplicacion en la ciudad.'), 'Educacion aplicacion');
});

test('"ss" is a mistake only where "ß" is in use; Switzerland has none', () => {
  assert.equal(errors('Die neue Strasse ist schön und ausserdem sehr lang.'), '');
  assert.equal(errors('Die neue Strasse ist schön und außerdem sehr lang.'), 'Strasse');
  assert.equal(errors('Die neue Strasse ist schön und außerdem sehr lang.', { swiss: true }), '');
});

test('language: the file name, --lang, or the line itself', () => {
  assert.equal(languageOfPath('src/locales/de.json'), 'de');
  assert.equal(languageOfPath('app_fr.arb'), 'fr');
  assert.equal(languageOfPath('docs\\es\\intro.md'), 'es');
  assert.equal(languageOfPath('messages.es-MX.po'), 'es');
  for (const file of ['main.js', 'desk/a.md', 'design.md', 'index.d.ts', 'order.json']) assert.equal(languageOfPath(file), undefined, file);
  assert.equal(errors('{"a": "Schliessen", "b": "Loeschen", "c": "spater"}', { file: 'de.json' }), 'Loeschen spater');
  assert.equal(languageOfPath('i18n/ru/x.po'), 'ru');
  for (const file of ['en.json', 'ru.json']) assert.equal(errors('{"a": "Submenu integrations", "b": "Resolution"}', { file }), '');
  assert.equal(errors('{"a": "Riempi il campo", "b": "Prosegui"}', { file: 'it.json' }), '');
  assert.equal(errors('Fur Sie', { lang: ['de'] }), 'Fur');
  assert.equal(errors('Datei loeschen'), 'loeschen');
  assert.equal(errors('Die Datei wurde fuer den Benutzer geloescht.', { lang: ['fr'] }), '');
  assert.equal(errors('# Intro\n\nThe file is for the user and it was deleted.\n\nDie Datei wurde fuer den Benutzer geloescht.\n'), 'fuer geloescht');
});

test('source files: text yes, names no', () => {
  assert.equal(errors("const loeschen = t('loeschen'); // Die Datei wird fuer den Benutzer geloescht\nbutton.title = 'Datei loeschen';", { file: 'a.js' }), 'fuer geloescht loeschen');
});

test('ignore: a word, a line, the line after', () => {
  const text = 'Die Loesung fuer das Problem ist da.';
  assert.equal(errors(text, { ignore: ['loesung'] }), 'fuer');
  assert.equal(errors(`${text} <!-- keepaccents: ignore -->`), '');
  assert.equal(errors(`<!-- keepaccents: ignore -->\n${text}\n${text}`), 'Loesung fuer');
});

test('with the old text: lost accents in any language, and only what is new', () => {
  const old = 'Die Loesung ist da.\nMerhaba dünya, çok güzel.\n';
  assert.deepEqual(found('Die Loesung ist da.\nMerhaba dunya, çok güzel.\n', { old }), ['e dunya>dünya']);
  assert.deepEqual(found('Die Loesung ist nicht da, sie kommt spaeter.\nMerhaba dünya, çok güzel.\n', { old }), ['e spaeter>später']);
  assert.deepEqual(found(old, { old }), []);
  const [first] = check('x\nund die Lösung fur alle', { old: 'x\nund die Lösung für alle' });
  assert.deepEqual([first.line, first.column, first.reason], [2, 16, 'lost']);
});

test('a corrected accent or verb form is only a warning, unless other words are damaged too', () => {
  const old = 'Además, el sistema contiene abstracciónes de nivel superior para los usuarios.';
  assert.deepEqual(check(old.replace('abstracciónes', 'abstracciones'), { old }).map(({ level }) => level), ['warning']);
  assert.deepEqual(check(old.replace('Además', 'Ademas'), { old }).map(({ level }) => level), ['error']);
  const french = 'Le contrôleur est démarré avec des réglages de sécurité pour le système.';
  assert.deepEqual(check(french.replace('démarré', 'démarre'), { old: french }).map(({ level }) => level), ['warning']);
  assert.deepEqual(check(french.replace('démarré', 'demarre').replace('sécurité', 'securite'), { old: french }).map(({ level }) => level), ['error', 'error']);
  assert.deepEqual(check('Die Verfugbarkeitszone ist für alle Benutzer da.', { old: 'Die Verfügbarkeitszone ist für alle Benutzer da.' }).map(({ level }) => level), ['error']);
});

test('Portuguese, Italian, Turkish', () => {
  assert.equal(errors('A configuracao do usuario nao foi encontrada, mas o servico ja esta ativo.'), 'configuracao usuario nao servico ja');
  assert.equal(errors('La configurazione non e piu disponibile perche la funzionalita del sistema e cambiata.'), 'piu perche funzionalita');
  assert.equal(errors("La gia' nota regola del sistema non è perche' il file della cartella."), '');
  assert.deepEqual(found('Bu dosya icin bir ornek ve cok guzel bir aciklama. Icin').map((line) => line.slice(2)), ['icin>için', 'ornek>örnek', 'cok>çok', 'guzel>güzel', 'aciklama>açıklama', 'Icin>İçin']);
});

test('fix changes only words with one possible spelling, and nothing else', () => {
  const text = '\uFEFFLa configuracion de la aplicacion esta en el menu.\r\nLe eleve a ete vu dans la salle avec le systeme.\r\n';
  const result = fix(text, check(text));
  assert.equal(result.text, '\uFEFFLa configuración de la aplicación esta en el menú.\r\nLe eleve a été vu dans la salle avec le système.\r\n');
  for (const { start, end, word } of result.left) assert.equal(result.text.slice(start, end), word);
  assert.ok(result.left.some(({ word }) => word === 'eleve'));
  assert.equal(fix('nichts zu tun', []).text, 'nichts zu tun');
});

test('word lists: every entry has an accent, and its plain spelling is a reduction of it', () => {
  assert.ok(['de', 'es', 'fr'].every((language) => LISTED.includes(language)));
  for (const language of LISTED) {
    const list = listOf(language);
    assert.ok(list.size > 2000, language);
    for (const [plain, entries] of list) for (const { word, flag } of entries) assert.ok(!isAccented(plain) && lostAccents(word, plain) && 'EWlsa'.includes(flag), `${language} ${word} ${plain} ${flag}`);
  }
  for (const word of ['schon', 'wurde', 'zahlen', 'neue', 'steuer', 'quelle', 'israel']) assert.ok(!listOf('de').get(word)?.some(({ flag }) => flag === 'E'), word);
  for (const word of ['esta', 'solo', 'hablo', 'ano', 'numero']) assert.ok(!listOf('es').get(word)?.some(({ flag }) => flag === 'E'), word);
  for (const word of ['valide', 'ou', 'sur', 'active', 'marche']) assert.ok(!listOf('fr').get(word)?.some(({ flag }) => flag === 'E'), word);
});

test('German compounds: found by their parts, ordinary words with ae, oe, ue are left alone', () => {
  assert.equal(compoundOf('weltraumbehoerde'), 'weltraumbehörde');
  assert.equal(compoundOf('verfuegbarkeitspruefung'), 'verfügbarkeitsprüfung');
  for (const word of ['intellektuelle', 'geheimtuerisch', 'steuerungsmodule', 'tetraedern', 'bauernhof', 'zuerkennung', 'neuentdeckung', 'quellenangabe', 'aufbauend', 'virtuellen', 'samoaner', 'koexistenz', 'treueschwur']) assert.equal(compoundOf(word), undefined, word);
});
