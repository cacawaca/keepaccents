import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { kindOf } from './prose.js';

const SKIPPED = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'vendor', '.next', 'target', '__pycache__', '.venv', 'venv']);
export const MAX_SIZE = 3_000_000;

/** Text of a file, or undefined when it is not UTF-8 text. The byte order mark stays, so that writing back is safe. */
export function decode(buffer) {
  if (buffer.length > MAX_SIZE || buffer.includes(0)) return undefined;
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer); } catch { return undefined; }
}

export function walk(folder) {
  return readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : walk(path);
    return entry.isFile() && kindOf(path) && !/(?:^|[.-])lock\b|\.min\./.test(entry.name) ? [path] : [];
  });
}

export const isFolder = (path) => statSync(path).isDirectory();

/** Settings from the nearest .keepaccents.json: { lang: [], ignore: [], swiss } */
export function settingsFor(folder, { lang = [], ignore = [] } = {}) {
  let settings = {};
  for (let at = resolve(folder); ; at = dirname(at)) {
    const file = join(at, '.keepaccents.json');
    if (existsSync(file)) {
      try { settings = JSON.parse(readFileSync(file, 'utf8')); } catch { throw new Error(`${file} is not valid JSON`); }
      break;
    }
    if (dirname(at) === at) break;
  }
  const languages = lang.length ? lang : [settings.lang ?? []].flat();
  return {
    lang: [...new Set(languages.map((name) => name.toLowerCase().split(/[-_]/)[0]))],
    swiss: languages.some((name) => /^de[-_](?:ch|li)$/i.test(name)),
    ignore: [...ignore, ...[settings.ignore ?? []].flat()],
  };
}
