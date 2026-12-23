# keepaccents

![keepaccents: Puts the lost accents back into AI-written text](docs/cover.svg)

**Your AI assistant writes "fuer" or "fur" instead of "für", "configuracion" instead of "configuración", and sometimes strips the accents that were already in your file. keepaccents names exactly those words before they are saved.**

[Русская версия](README.ru.md)

```console
$ npx github:cacawaca/keepaccents notes.md
notes.md
  3:5      error    Loesung -> Lösung
  3:13     error    fuer -> für
  3:45     error    oeffnen -> öffnen
  3:63     error    Verzogerung -> Verzögerung
  4:8      warning  anos -> años
  4:20     error    aplicacion -> aplicación
  4:39     error    produccion -> producción
  4:55     error    ningun -> ningún
  5:4      error    reseau -> réseau
  5:13     error    ete -> été
  5:34     error    securite -> sécurité
  5:46     error    systeme -> système
  Look at these in the same lines: andern (ändern?), esta (está, ésta?), a (à?), ou (où?)

11 errors, 1 warning.
```

People have reported this to Claude Code for German ([#14131](https://github.com/anthropics/claude-code/issues/14131)), Spanish ([#63729](https://github.com/anthropics/claude-code/issues/63729)), French ([#65127](https://github.com/anthropics/claude-code/issues/65127)) and Turkish ([#13939](https://github.com/anthropics/claude-code/issues/13939)). Rules in CLAUDE.md help only for a while; a check on the text does not forget. No dependencies, no network, no model calls.

## In Claude Code

```
/plugin marketplace add cacawaca/keepaccents
/plugin install keepaccents@keepaccents
```

Needs Node.js 20 or newer. The hook looks at every Edit and Write before it runs:

- **Accents that were in the file and are gone**, in any language with Latin letters. No dictionary: a word counts when it stands in the same place with the same letters. Moved, renamed and rewritten text does not.
- **New words that do not exist without accents**, from word lists for German, Spanish, French, Italian, Portuguese and Turkish. The language is recognised line by line.

A short text with errors is not written, and Claude gets the list of words to correct. A long new file is written and Claude is told which words to correct in it, because writing it again would cost more. The hook never approves a command, so your permission rules keep working.

| Setting | Effect |
| :- | :- |
| `KEEPACCENTS_MODE=fix` | correct words with one possible spelling before they are written |
| `KEEPACCENTS_MODE=note` | tell Claude, never block |
| `KEEPACCENTS_LANG=de` | also check short labels whose language is not clear |
| `.keepaccents.json` | `{ "lang": ["de"], "ignore": ["Mueller"] }`; `"de-CH"` accepts "Strasse" |
| `keepaccents: ignore` in a comment | skip this line and the next |

## Everywhere else

```bash
npx github:cacawaca/keepaccents docs/ README.md        # files and folders
npx github:cacawaca/keepaccents diff                   # changes since the last commit, lost accents included
npx github:cacawaca/keepaccents diff --staged          # for a pre-commit hook
npx github:cacawaca/keepaccents compare old.md new.md
npx github:cacawaca/keepaccents diff --fix             # correct words with a single possible spelling
```

`--lang de,fr`, `--ignore "Mueller"`, `--strict` (warnings count too), `--json`. Exit code 0: no errors, 1: errors, 2: bad usage. The [pre-commit](https://pre-commit.com) hook id is `keepaccents`. From JavaScript: `import { check, fix } from 'keepaccents'`.

It reads prose only: strings and comments in source files, values in JSON, YAML and `.po`, text in Markdown and HTML. Code, URLs, paths, slugs, e-mail addresses and words in capitals are skipped.

| Level | Meaning | Example |
| :- | :- | :- |
| error | no such word, or the accents were there before | `fuer`, `tambien`, `reseau` |
| warning | the plain spelling exists but is rare, or may be a name | `ano`, `numero`, `Mueller` |
| hint | both are common; shown only in lines with an error | `esta`, `ou`, `a` |

## How well it works

Measured on Wikinews articles, which were not used for the word lists. All accents were removed, then the words were checked as new text:

| | words | errors: accents dropped | errors + warnings | paragraphs with an error | errors in untouched text | of these correct words |
| :- | -: | -: | -: | -: | -: | -: |
| German | 291,977 | 67% (ae/oe/ue: 88%) | 80% (96%) | 98% (99%) | 21 | 20 |
| Spanish | 290,399 | 60% | 77% | 98% | 37 | 5 |
| French | 302,598 | 64% | 68% | 99% | 33 | 1 |
| Portuguese | 291,733 | 65% | 78% | 97% | 50 | 0 |
| Italian | 288,224 | 44% | 48% | 84% | 10 | 0 |
| Turkish | 52,683 | 82% | 85% | 99.8% | 3 | 2 |

"Paragraphs" are those with three or more accented words: one that lost its accents hardly ever goes unnoticed, even though a third of the single words can be right either way. The 154 errors in the untouched articles were read one by one: 126 are real mistakes in the articles, 17 are Swiss spellings in German text, 11 are correct words or names (0.07 in 10,000 words). In software documentation (Kubernetes, MDN) 95% of German words in ae/oe/ue spelling are found, and in 150 Spanish MDN pages it reported 86 errors, nearly all of them real.

With the old text at hand, all but one of 92,000 removed accents were found in German, Spanish, French, Czech and Polish texts. In 360 real edits of Kubernetes translations it gave 8 reports; all were corrections by the translators (`abstracciónes` to `abstracciones`), and they are now warnings.

The same 30,000 to 36,000 words with other tools:

| | German, dropped | German, ae/oe/ue | Spanish | French | reports in 10,000 untouched words |
| :- | -: | -: | -: | -: | -: |
| keepaccents, errors | 66% | 85% | 61% | 66% | 1 |
| cspell with its dictionaries | 69% | 3% | 60% | 45% | 157 to 217 |
| srgn --german | 8% | **98%** | - | - | 12 changed |

cspell reports every unknown word, names included, and accepts ae/oe/ue on purpose. srgn expects a text in that spelling; on correct German it makes "Rußland" out of "Russland".

## Limits

- Words that are right both ways (`schon`/`schön`, `wurde`/`würde`, `hablo`/`habló`, `valide`/`validé`) are never errors in new text. Read the sentence yourself, above all in French and Spanish.
- German compounds that are in no list are recognised only in the two-letter spelling: `Weltraumbehoerde`, not `Weltraumbehorde`.
- Rare foreign words and names can be reported. Polish, Czech and Swedish lists were built and dropped, because they reported too many correct words; lost accents are found there too.
- A single verb form that changed its accent (`démarré` to `démarre`) is a warning, since it may be a correction.
- The hook does not see chat answers or files written by shell commands. `diff` catches the latter.
- Word lists come from open sources, see [NOTICE](NOTICE); `scripts/build-lists.js` rebuilds them.

**Related:** [srgn](https://github.com/alexpovel/srgn) `--german` is very good at turning ae, oe, ue and ss back in German text you know to be in that spelling; it changes words rather than reporting them. [cspell](https://cspell.org) finds every kind of spelling error, if you maintain its word list. [mojibake-guard](https://github.com/yoggydev/mojibake-guard) checks that the bytes on disk are the ones that were sent.

<!-- family -->
## More tools

Small, no dependencies, one job each.

| | |
| :- | :- |
| **Saving tokens** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Design** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Safety** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Code and agents** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Building AI apps** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Text and data** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

## License

MIT. Sources of the word lists: [NOTICE](NOTICE).
