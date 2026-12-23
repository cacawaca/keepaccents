# keepaccents

![keepaccents: возвращает потерянные ü, ñ и é](docs/cover.svg)

**ИИ-ассистент пишет «fuer» или «fur» вместо «für», «configuracion» вместо «configuración», а иногда стирает диакритику, которая в файле уже была. keepaccents называет эти слова до того, как они попадут в файл.**

[English version](README.md)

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

На это жалуются пользователи Claude Code: немецкий ([#14131](https://github.com/anthropics/claude-code/issues/14131)), испанский ([#63729](https://github.com/anthropics/claude-code/issues/63729)), французский ([#65127](https://github.com/anthropics/claude-code/issues/65127)), турецкий ([#13939](https://github.com/anthropics/claude-code/issues/13939)). Правило в CLAUDE.md помогает ненадолго, а проверка самого текста срабатывает каждый раз. Зависимостей нет, сеть и модели не нужны.

## В Claude Code

```
/plugin marketplace add cacawaca/keepaccents
/plugin install keepaccents@keepaccents
```

Нужен Node.js 20 или новее. Хук смотрит каждую правку (Edit и Write) до записи:

- **Диакритика была и пропала**: для любого языка с латиницей и без словаря. Слово считается тем же, если стоит на том же месте и состоит из тех же букв. Переставленный, переименованный и переписанный текст не считается потерей.
- **Новые слова, которых без диакритики не бывает**: по спискам слов для немецкого, испанского, французского, итальянского, португальского и турецкого. Язык определяется построчно.

Короткий текст с ошибками не записывается, Claude получает список слов для исправления. Длинный новый файл записывается, а список приходит следом: писать его заново дороже. Хук никогда не одобряет команды сам, ваши правила доступа действуют как раньше.

| Настройка | Что делает |
| :- | :- |
| `KEEPACCENTS_MODE=fix` | сам исправляет слова с единственным вариантом написания до записи |
| `KEEPACCENTS_MODE=note` | только сообщает Claude, не блокирует |
| `KEEPACCENTS_LANG=de` | проверять и короткие подписи, по которым язык не понять |
| `.keepaccents.json` | `{ "lang": ["de"], "ignore": ["Mueller"] }`; `"de-CH"` допускает «Strasse» |
| `keepaccents: ignore` в комментарии | пропустить эту и следующую строку |

## Без Claude Code

```bash
npx github:cacawaca/keepaccents docs/ README.md        # файлы и папки
npx github:cacawaca/keepaccents diff                   # изменения с последнего коммита, включая потерянную диакритику
npx github:cacawaca/keepaccents diff --staged          # для хука pre-commit
npx github:cacawaca/keepaccents compare old.md new.md
npx github:cacawaca/keepaccents diff --fix             # исправить слова с единственным вариантом
```

`--lang de,fr`, `--ignore "Mueller"`, `--strict` (считать и предупреждения), `--json`. Код 0: ошибок нет, 1: есть, 2: неверный вызов. Для [pre-commit](https://pre-commit.com) идентификатор хука `keepaccents`. Из JavaScript: `import { check, fix } from 'keepaccents'`.

Проверяется только текст: строки и комментарии в исходниках, значения в JSON, YAML и `.po`, текст в Markdown и HTML. Код, ссылки, пути, адреса почты и слова из одних заглавных букв пропускаются.

| Уровень | Что значит | Пример |
| :- | :- | :- |
| error | такого слова нет, или диакритика раньше была | `fuer`, `tambien`, `reseau` |
| warning | такое слово есть, но редкое, или это может быть имя | `ano`, `numero`, `Mueller` |
| hint | оба слова обычные; показывается только в строках с ошибкой | `esta`, `ou`, `a` |

## Насколько это работает

Измерено на статьях Wikinews, которые не использовались для списков слов. Из текста убрали всю диакритику и проверили его как новый:

| | слов | ошибки: диакритика стёрта | ошибки и предупреждения | абзацы с ошибкой | ошибок в нетронутом тексте | из них верные слова |
| :- | -: | -: | -: | -: | -: | -: |
| немецкий | 291,977 | 67% (ae/oe/ue: 88%) | 80% (96%) | 98% (99%) | 21 | 20 |
| испанский | 290,399 | 60% | 77% | 98% | 37 | 5 |
| французский | 302,598 | 64% | 68% | 99% | 33 | 1 |
| португальский | 291,733 | 65% | 78% | 97% | 50 | 0 |
| итальянский | 288,224 | 44% | 48% | 84% | 10 | 0 |
| турецкий | 52,683 | 82% | 85% | 99,8% | 3 | 2 |

«Абзацы» здесь те, где не меньше трёх слов с диакритикой: испорченный абзац почти никогда не проходит незамеченным, хотя примерно треть отдельных слов верна в обоих видах. Все 154 ошибки в нетронутых статьях прочитаны по одной: 126 оказались настоящими опечатками в статьях, 17 швейцарским написанием в немецком тексте, 11 верными словами или именами (0,07 на 10 000 слов). В документации (Kubernetes, MDN) находится 95% немецких слов, записанных через ae/oe/ue, а в 150 испанских страницах MDN нашлось 86 ошибок, почти все настоящие.

Когда есть старый текст, из 92 000 стёртых знаков не найден только один (немецкий, испанский, французский, чешский, польский). На 360 реальных правках переводов Kubernetes было 8 срабатываний, и все это исправления переводчиков (`abstracciónes` на `abstracciones`); теперь такие случаи дают предупреждение.

Те же 30-36 тысяч слов и другие инструменты:

| | немецкий, стёрто | немецкий, ae/oe/ue | испанский | французский | срабатываний на 10 000 нетронутых слов |
| :- | -: | -: | -: | -: | -: |
| keepaccents, ошибки | 66% | 85% | 61% | 66% | 1 |
| cspell со своими словарями | 69% | 3% | 60% | 45% | 157-217 |
| srgn --german | 8% | **98%** | - | - | 12 замен |

cspell отмечает каждое незнакомое слово, включая имена, а ae/oe/ue принимает намеренно. srgn рассчитан на текст в такой записи: в правильном немецком он делает из «Russland» «Rußland».

## Ограничения

- Слова, верные в обоих видах (`schon`/`schön`, `wurde`/`würde`, `hablo`/`habló`, `valide`/`validé`), в новом тексте ошибкой не считаются. Такие предложения нужно прочитать самому, особенно во французском и испанском.
- Немецкие составные слова, которых нет в списке, узнаются только в записи двумя буквами: `Weltraumbehoerde`, но не `Weltraumbehorde`.
- Иногда в отчёт попадают редкие иностранные слова и имена. Списки для польского, чешского и шведского были сделаны и убраны: они ругались на слишком многие верные слова. Потерянная диакритика находится и в этих языках.
- Одна изменённая форма глагола (`démarré` на `démarre`) даёт предупреждение: это может быть исправлением.
- Хук не видит ответов в чате и файлов, записанных командами оболочки. Последние ловит `diff`.
- Списки слов взяты из открытых источников, см. [NOTICE](NOTICE); их пересобирает `scripts/build-lists.js`.

**Похожие инструменты:** [srgn](https://github.com/alexpovel/srgn) с `--german` отлично возвращает умлауты вместо ae, oe, ue и ss в немецком тексте, про который известно, что он так записан; он меняет слова, а не сообщает о них. [cspell](https://cspell.org) ищет любые опечатки, если вести для него свой список слов. [mojibake-guard](https://github.com/yoggydev/mojibake-guard) проверяет, что на диск попали те же байты, которые были отправлены.

<!-- family -->
## Другие инструменты

Маленькие, без зависимостей, каждый делает одно дело.

| | |
| :- | :- |
| **Экономия токенов** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Дизайн** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Безопасность** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Код и агенты** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Разработка ИИ-приложений** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Тексты и данные** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

Лицензия: MIT. Источники списков слов: [NOTICE](NOTICE).
