import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proseOf } from '../src/index.js';
import { tokenize } from '../src/tokens.js';

const words = (text, file, options) => { const prose = proseOf(text, file, options); assert.equal(prose.length, text.length); return tokenize(prose).filter(({ code }) => !code).map(({ word }) => word).join(' '); };

test('Markdown: no code, addresses, slugs, paths or front matter keys', () => {
  assert.equal(words('---\ntitle: Neue Seite\nslug: ueber-uns\n---\n# Kopf {#ueber-uns}\nText `fuer` [Link](/ueber-uns/groesse) und https://a.de/fuer?x=ueber, mail@fuer.de.\n```js\nfuer\n```\nEnde <img alt="Ein Bild" src="fuer.png"> &uuml; data/groesse.csv\n', 'a.md'), 'Neue Seite Kopf Text Link und Ende Ein Bild');
  assert.equal(words('peut-etre, E-Mail-Adresse, "ueber-uns", {{ groesse }} ${groesse} %{groesse} @fuer --fuer snake_fuer camelFuer fuer2', 'a.md'), 'peut etre E Mail Adresse');
  assert.equal(words('~~~\noffen fuer', 'a.md'), '');
});

test('source code: strings and comments only, and no names in quotes', () => {
  assert.equal(words("const fuer = 'Bitte warten'; // Ein Kommentar\nconst r = /fuer 'x/g, k = t('fuer'), q = 'Fertig'; /* zwei\nZeilen */ x = `Hallo ${fuer} da`;", 'a.ts'), 'Bitte warten Ein Kommentar Fertig zwei Zeilen Hallo da');
  assert.equal(words('<p className="fuer">Hallo Welt</p>{a > b ? fuer : c}<b title="Mein Titel">\n  Zwei Worte\n</b>', 'a.tsx'), 'Hallo Welt Mein Titel Zwei Worte');
  assert.equal(words('fuer = "Ein Text"  # Kommentar\n"""Doku\nText"""\nurl = "https://a.b/fuer"\n', 'a.py'), 'Ein Text Kommentar Doku Text');
  assert.equal(words('fuer "a\\nb c" // it\'s ok', 'a.go'), 'a b c it s ok');
  assert.equal(words("SELECT fuer FROM t WHERE n = 'Ein Text' -- Notiz", 'a.sql'), 'Ein Text Notiz');
  assert.equal(words("x = 'größe'", 'a.js'), '');
  assert.equal(words("x = 'größe'", 'a.js', { keys: true }), 'größe');
});

test('data and markup files', () => {
  assert.equal(words('{"fuer": "Ein Text\\nneu", "typ": "fuer", "n": [1, "Zwei Worte"]}', 'a.json'), 'Ein Text neu Zwei Worte');
  assert.equal(words('fuer: Ein Text # Notiz\nslug: fuer\n- "fuer": Zwei\n', 'a.yaml'), 'Ein Text Notiz Zwei');
  assert.equal(words('msgid "fuer"\nmsgstr "Ein Text"\n"und mehr"\n', 'a.po'), 'Ein Text und mehr');
  assert.equal(words('<html><style>.fuer{}</style><script>let fuer="Zwei Worte"</script><p id="fuer" title="Titel">Text <code>fuer</code></p>', 'a.html'), 'Zwei Worte Titel Text');
});

test('unclosed strings, comments and tags end somewhere', () => {
  for (const text of ['"abc', "'", '/* x', '`${', '<a title="', '```', '"""', '\\', '"\\']) for (const file of ['a.js', 'a.py', 'a.md', 'a.html', 'a.json', 'a.po', 'a.java', 'a.yaml']) assert.equal(proseOf(text, file).length, text.length, `${file} ${text}`);
});
