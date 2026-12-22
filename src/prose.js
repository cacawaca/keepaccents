import { basename, extname } from 'node:path';

// Every function here returns a text of the same length in which everything that is not prose is blanked out, so
// offsets and line numbers stay valid.
const blank = (text) => text.replace(/[^\r\n]/g, ' ');

const C_LIKE = { line: ['//'], block: [['/*', '*/']], quotes: ['"', "'"] };
const HASH = { line: ['#'], block: [], quotes: ['"', "'"] };
const CODE = {
  js: { ...C_LIKE, quotes: ['"', "'", '`'], regex: true, jsx: true }, go: { ...C_LIKE, quotes: ['"', '`'] }, c: { ...C_LIKE, quotes: ['"'] }, rust: { ...C_LIKE, quotes: ['"'] },
  java: { ...C_LIKE, quotes: ['"""', '"'] }, swift: { ...C_LIKE, quotes: ['"""', '"'] }, dart: { ...C_LIKE, quotes: ['"""', "'''", '"', "'"] },
  python: { ...HASH, quotes: ['"""', "'''", '"', "'"] }, hash: HASH, php: { ...C_LIKE, line: ['//', '#'] },
  sql: { line: ['--'], block: [['/*', '*/']], quotes: ["'"] }, lua: { line: ['--'], block: [['--[[', ']]']], quotes: ['"', "'"] }, css: { line: [], block: [['/*', '*/']], quotes: ['"', "'"] }, scss: { ...C_LIKE },
};
const BY_EXTENSION = {
  js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', tsx: 'js', mts: 'js', cts: 'js', go: 'go', c: 'c', h: 'c', cc: 'c', cpp: 'c', hpp: 'c', cs: 'c', rs: 'rust', java: 'java', kt: 'java', kts: 'java', scala: 'java', groovy: 'java',
  swift: 'swift', dart: 'dart', py: 'python', pyi: 'python', rb: 'hash', sh: 'hash', bash: 'hash', zsh: 'hash', ps1: 'hash', r: 'hash', ex: 'hash', exs: 'hash', pl: 'hash', dockerfile: 'hash', tf: 'hash', makefile: 'hash', php: 'php', sql: 'sql', lua: 'lua', css: 'css', scss: 'scss', less: 'scss',
};
const MARKUP = new Set(['html', 'htm', 'xhtml', 'xml', 'svg', 'vue', 'svelte', 'astro', 'xaml', 'resx', 'xliff', 'xlf', 'razor', 'cshtml', 'jsp', 'twig', 'hbs', 'ejs']);
const PROSE = new Set(['', 'md', 'mdx', 'markdown', 'txt', 'text', 'rst', 'adoc', 'tex', 'csv', 'tsv', 'srt', 'vtt']);

export function kindOf(file = '') {
  const name = basename(file).toLowerCase();
  const extension = extname(name).slice(1);
  if (/^(?:dockerfile|makefile|gemfile|rakefile)$/.test(name)) return 'code';
  if (BY_EXTENSION[extension]) return 'code';
  if (MARKUP.has(extension)) return 'markup';
  if (extension === 'json' || extension === 'arb' || extension === 'jsonc' || extension === 'json5' || extension === 'xcstrings' || extension === 'ipynb' || extension === 'jsonl' || extension === 'webmanifest') return 'json';
  if (['yml', 'yaml', 'toml', 'ini', 'properties', 'cfg', 'conf', 'env', 'strings'].includes(extension) || name.startsWith('.env')) return 'keys';
  if (extension === 'po' || extension === 'pot') return 'po';
  return PROSE.has(extension) ? 'prose' : undefined;
}

/**
 * The prose of a file. A single lower-case word in quotes ('groesse') is usually a name inside a program or a
 * configuration, so it is blanked out too, unless `keys` is true.
 */
export function proseOf(text, file = '', { keys: withKeys = false } = {}) {
  const kind = kindOf(file);
  const extension = extname(file).slice(1).toLowerCase() || basename(file).toLowerCase();
  if (kind === 'code') return hideAddresses(code(text, CODE[BY_EXTENSION[extension]] ?? HASH, withKeys));
  if (kind === 'markup') return hideAddresses(markup(text));
  if (kind === 'json') return hideAddresses(tags(json(text, withKeys)));
  if (kind === 'keys') return hideAddresses(tags(keys(text)));
  if (kind === 'po') return hideAddresses(tags(po(text)));
  return hideAddresses(tags(markdown(text)));
}

// URLs, e-mail, @names, paths, file names, {{placeholders}}, command options.
const ADDRESSES = [
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)\]]+/gi, /\bwww\.[^\s"'<>)\]]+/gi, /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu, /(?<![\p{L}\d])@[\p{L}\d_/-]+/gu,
  /(?<![\p{L}\d<])(?:~|\.{1,2})?\/[\p{L}\d_.@-]+(?:\/[\p{L}\d_.@*-]*)*/gu, /[\p{L}\d_.@-]+(?:[/\\][\p{L}\d_.@*-]+){2,}/gu, /[\p{L}\d_-]+(?:[/\\][\p{L}\d_-]+)*\.(?:[a-z]{2,4}\d?|[ch])\b(?!\p{L})/gu,
  /\{\{[^{}]*\}\}/g, /\$\{[^{}]*\}/g, /[%$]?\{[\w.,\s]*\}/g, /(?<=^|\s)--?[a-z][\w-]*/gi, /&[a-z]+;/gi,
];
function hideAddresses(text) {
  let result = text;
  for (const pattern of ADDRESSES) result = result.replace(pattern, blank);
  return result;
}

function markdown(text) {
  return text
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/, (front) => keys(front))
    .replace(/^([ \t>]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t>]*\2[`~]*[ \t]*$|(?![\s\S]))/gm, blank)
    .replace(/(`+)(?!`)[^\n]*?(?<!`)\1(?!`)/g, blank)
    .replace(/(\]\()([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)/g, (_, open, target) => open + blank(target))
    .replace(/^( {0,3}\[[^\]\n]+\]:)(\s*\S+)/gm, (_, label, target) => label + blank(target))
    .replace(/\{#[^}\n]*\}|\{\{[<%][\s\S]*?[%>]\}\}|(\]\[)[^\]\n]*(?=\])/g, blank);
}

// Tags go, but texts that people read in attributes stay.
const READ = /(\s(?:alt|title|placeholder|label|aria-label|summary|content|text|header|caption|description|tooltip|heading|subtitle|message)\s*=\s*)("[^"]*"|'[^']*'|\{\s*"[^"]*"\s*\}|\{\s*'[^']*'\s*\})/gi;
function tags(text) {
  return text.replace(/<\/?[a-zA-Z][^<>\n]*(?:\n[^<>]*)*>/g, (tag) => {
    let kept = blank(tag);
    for (const m of tag.matchAll(READ)) {
      const from = m.index + m[1].length;
      kept = kept.slice(0, from) + m[2].replace(/[{}]/g, ' ') + kept.slice(from + m[2].length);
    }
    return kept;
  });
}

function markup(text) {
  const inner = (pattern, syntax) => (_, open, body, close) => open + (pattern ? code(body, syntax) : '') + close;
  const readable = text
    .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, inner(true, CODE.js))
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, inner(true, CODE.scss))
    .replace(/(<(?:code|pre|kbd|samp)\b[^>]*>)([\s\S]*?)(<\/(?:code|pre|kbd|samp)>)/gi, (_, open, body, close) => open + blank(body) + close);
  return tags(readable);
}

function json(text, withKeys) {
  return text.replace(/"(?:[^"\\\n]|\\.)*"(\s*:)?|[^"]+/g, (part, colon) => (part[0] === '"' && colon === undefined && (withKeys || !looksLikeKey(part.slice(1, -1))) ? unescaped(part) : blank(part)));
}

const keys = (text) => text.replace(/^(\s*(?:-\s+)?)(["']?[\w.\p{L}-]+["']?\s*[:=])([^\n]*)/gmu, (_, indent, key, value) => {
  const technical = /^["']?(?:slug|id|url|href|permalink|path|file|image|layout|type|key|aliases|redirect\w*|content_type)\b/i.test(key);
  return indent + blank(key) + (technical ? blank(value) : value);
});

const po = (text) => {
  let field = '';
  return text.replace(/^.*$/gm, (line) => {
    const m = /^(msgctxt|msgid_plural|msgid|msgstr)/.exec(line);
    if (m) field = m[1];
    if (line.startsWith('#') || !line.trim()) { field = ''; return /^#[ .]/.test(line) ? line : blank(line); }
    return field === 'msgstr' ? blank(line.slice(0, line.indexOf('"'))) + unescaped(line.slice(line.indexOf('"'))) : blank(line);
  });
};

// "\n" must not become the letter n of the next word.
const unescaped = (text) => text.replace(/\\(?:u[\da-fA-F]{4}|.)/g, blank);

function code(text, syntax, withKeys = false) {
  const out = [];
  let i = 0;
  let last = ''; // last visible character outside strings and comments
  const keep = (end) => { out.push(text.slice(i, end)); i = end; };
  const hide = (end) => { out.push(blank(text.slice(i, end))); i = end; };
  const find = (needle, from) => { const at = text.indexOf(needle, from); return at < 0 ? text.length : at + needle.length; };
  const at = (needle) => text.startsWith(needle, i);
  while (i < text.length) {
    const block = syntax.block.find(([open]) => at(open));
    if (block) { keep(find(block[1], i + block[0].length)); continue; }
    const comment = syntax.line.find(at);
    if (comment && !(comment === '#' && /[\w$&{[]/.test(text[i - 1] ?? ''))) { const end = text.indexOf('\n', i); keep(end < 0 ? text.length : end); continue; }
    const quote = syntax.quotes.find(at);
    if (quote) {
      const end = stringEnd(text, i + quote.length, quote);
      const body = text.slice(i, end);
      out.push(!withKeys && looksLikeKey(body.slice(quote.length, -quote.length)) ? blank(body) : unescaped(body));
      i = end;
      last = quote;
      continue;
    }
    if (syntax.regex && text[i] === '/' && /[=(,:;!&|?{}[\n]|^$/.test(last)) {
      const m = /^\/(?:[^/\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\//.exec(text.slice(i, i + 500));
      if (m) { hide(i + m[0].length); last = '/'; continue; }
    }
    if (syntax.jsx && text[i] === '>' && last !== '=') {
      const m = /^>([^<>{}=;()`]*\p{L}[^<>{}=;()`]*)(?=<|\{)/u.exec(text.slice(i, i + 2000));
      if (m) { hide(i + 1); keep(i + m[1].length); last = '>'; continue; }
    }
    if (!/\s/.test(text[i])) last = text[i];
    hide(i + 1);
  }
  return out.join('');
}

function stringEnd(text, from, quote) {
  const multiline = quote.length > 1 || quote === '`';
  for (let i = from; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text.startsWith(quote, i)) return i + quote.length;
    else if (text[i] === '\n' && !multiline) return i;
  }
  return text.length;
}

// 'groesse', "main-menue", 'app.titel', "SELECT_X": names inside a program. "Loeschen" and "bitte warten" are text.
const looksLikeKey = (body) => !/\s/.test(body) && !/^\p{Lu}\p{Ll}+(?:-\p{L}+)*[.!?:…]*$/u.test(body);
