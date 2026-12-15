import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();
const SCAN_ROOTS = ['packages', 'apps'];
const STATIC_CATALOG_ALLOWLIST = new Set([
  'packages/shared/src/currencies.ts',
]);
const FORBIDDEN_WEB_ROOT_DIRS = new Set(['utils', 'helpers', 'hooks', 'lib', 'types']);
const MAX_SOURCE_LINES = 200;
const MAX_TEST_LINES = 220;
const MAX_COMMENT_WORDS = 8;
const PARSE_FLOAT_ROOTS = ['packages/accounting-core/src/', 'apps/api/src/'];

const TS_FILE_RE = /\.[cm]?tsx?$/;
const TEST_FILE_RE = /\.test\.[cm]?tsx?$/;

function isTestFile(rel) {
  return rel.includes('/__tests__/') || TEST_FILE_RE.test(rel);
}

export function countLines(content) {
  return content.length === 0 ? 0 : content.replace(/(?:\r\n|\r|\n)$/, '').split(/\r\n|\r|\n/).length;
}

const REGEX_PREFIX = /(?:[=(,:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|case|do|else|in|of|void|yield|await|delete|throw|new))$/;

function regexAllowed(code) {
  const tail = code.trimEnd();

  if (tail === '') {
    return true;
  }

  if (/(?:\+\+|--)$/.test(tail)) {
    return false;
  }

  return REGEX_PREFIX.test(tail.slice(-40));
}

function readQuoted(content, start, quote) {
  let i = start + 1;

  while (i < content.length && content[i] !== quote && content[i] !== '\n') {
    i += content[i] === '\\' ? 2 : 1;
  }

  return i + 1;
}

function readRegex(content, start) {
  let i = start + 1;
  let inClass = false;

  while (i < content.length && content[i] !== '\n') {
    const ch = content[i];

    if (ch === '\\') {
      i += 2;
      continue;
    }

    if (ch === '[' || ch === ']') {
      inClass = ch === '[';
    } else if (ch === '/' && !inClass) {
      break;
    }

    i += 1;
  }

  return i + 1;
}

function readTemplateText(content, start, out) {
  let i = start;

  while (i < content.length && content[i] !== '`') {
    if (content[i] === '\\') {
      i += 2;
    } else if (content[i] === '$' && content[i + 1] === '{') {
      out.strings.push(content.slice(start, i));

      return { next: i + 2, open: true };
    } else {
      i += 1;
    }
  }

  out.strings.push(content.slice(start, i));

  return { next: i + 1, open: false };
}

export function scanTsTokens(rawContent) {
  const content = rawContent.replace(/\r\n?/g, '\n');
  const out = { code: '', strings: [], blockComments: [], lineComments: [] };
  const braces = [];
  let i = 0;

  const enterTemplate = (from) => {
    const { next, open } = readTemplateText(content, from, out);

    out.code += '``';
    i = next;

    if (open) {
      braces.push(0);
    }
  };

  while (i < content.length) {
    const ch = content[i];
    const pair = content.slice(i, i + 2);

    if (pair === '//' && content[i - 1] !== ':') {
      const stop = content.indexOf('\n', i);
      const end = stop === -1 ? content.length : stop;

      out.lineComments.push(content.slice(i + 2, end));
      i = end;
    } else if (pair === '/*') {
      const stop = content.indexOf('*/', i + 2);
      const end = stop === -1 ? content.length : stop;

      out.blockComments.push(content.slice(i + 2, end));
      out.code += ' ';
      i = end + 2;
    } else if (ch === '\'' || ch === '"') {
      const end = readQuoted(content, i, ch);

      out.strings.push(content.slice(i + 1, end - 1));
      out.code += ch + ch;
      i = end;
    } else if (ch === '`') {
      enterTemplate(i + 1);
    } else if (ch === '/' && regexAllowed(out.code)) {
      const end = readRegex(content, i);

      out.strings.push(content.slice(i, end));
      out.code += '/ /';
      i = end;
    } else if (ch === '}' && braces.length > 0 && braces[braces.length - 1] === 0) {
      braces.pop();
      enterTemplate(i + 1);
    } else {
      if (braces.length > 0 && (ch === '{' || ch === '}')) {
        braces[braces.length - 1] += ch === '{' ? 1 : -1;
      }

      out.code += ch;
      i += 1;
    }
  }

  return out;
}

export function hasSlashLineComment(tokens) {
  return tokens.lineComments.some(text => !text.startsWith('/'));
}

function longBlockComments(tokens) {
  const long = [];

  for (const comment of tokens.blockComments) {
    const words = comment.replace(/^\*+/, '').split(/\s+/).filter(word => word && word !== '*');

    if (words.length > MAX_COMMENT_WORDS) {
      long.push(words.length);
    }
  }

  return long;
}

export function sourceHygiene(rel, tokens) {
  const found = [];
  const { code } = tokens;
  const codeAndComments = [code, ...tokens.blockComments, ...tokens.lineComments].join('\n');

  if (/@ts-(ignore|expect-error|nocheck)\b/.test(codeAndComments)) {
    found.push(`Forbidden @ts-ignore/@ts-expect-error/@ts-nocheck in: ${rel}`);
  }

  if (/eslint-disable/.test(codeAndComments)) {
    found.push(`Forbidden eslint-disable in: ${rel}`);
  }

  if (/\bas\s+unknown\s+as\b/.test(code)) {
    found.push(`Forbidden 'as unknown as' double cast in: ${rel}`);
  }

  if (PARSE_FLOAT_ROOTS.some(root => rel.startsWith(root)) && /\bparseFloat\s*\(/.test(code)) {
    found.push(`Forbidden parseFloat( in money-critical source (use @tezaccount/shared): ${rel}`);
  }

  for (const words of longBlockComments(tokens)) {
    found.push(`Block comment exceeds ${MAX_COMMENT_WORDS} words (${words} words) in: ${rel}`);
  }

  return found;
}

function walk(root, dir, errors) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.turbo') {
      continue;
    }

    const full = join(dir, entry);
    const stat = statSync(full);
    const rel = relative(root, full);

    if (stat.isDirectory()) {
      if (/[A-Z]/.test(entry)) {
        errors.push(`Non-kebab-case directory: ${rel}`);
      }

      if (rel.startsWith('apps/web/src/') && rel.split('/').length === 4 && FORBIDDEN_WEB_ROOT_DIRS.has(entry)) {
        errors.push(`Forbidden frontend root dump folder: ${rel}`);
      }

      walk(root, full, errors);
      continue;
    }

    if (!TS_FILE_RE.test(entry)) {
      continue;
    }

    if (/[A-Z]/.test(basename(entry))) {
      errors.push(`Non-kebab-case filename: ${rel}`);
    }

    const content = readFileSync(full, 'utf8');
    const lineCount = countLines(content);

    const maxLines = isTestFile(rel) ? MAX_TEST_LINES : MAX_SOURCE_LINES;

    if (!STATIC_CATALOG_ALLOWLIST.has(rel) && lineCount > maxLines) {
      errors.push(`File exceeds ${maxLines}-line limit (${lineCount} lines): ${rel}`);
    }

    if (/\bconsole\.log\s*\(/.test(content)) {
      errors.push(`Forbidden console.log in: ${rel}`);
    }

    if (/:\s*any\b|\bas\s+any\b/.test(content)) {
      errors.push(`Forbidden 'any' type in: ${rel}`);
    }

    const tokens = scanTsTokens(content);

    if (hasSlashLineComment(tokens)) {
      errors.push(`Use /* <=8 words */ block comments instead of // in: ${rel}`);
    }

    if (!isTestFile(rel)) {
      errors.push(...sourceHygiene(rel, tokens));
    }

    if (rel.startsWith('apps/api/src/') && rel.endsWith('.routes.ts') && /\btry\s*\{/.test(content)) {
      errors.push(`Forbidden try/catch in route file (use app.onError): ${rel}`);
    }

    if (
      rel.startsWith('apps/api/src/') &&
      !isTestFile(rel) &&
      !rel.endsWith('nominal-codes.ts') &&
      /['"](11|12|23|31|41|51|71)\d{4}['"]/.test(content)
    ) {
      errors.push(`Raw 6-digit nominal code outside nominal-codes.ts: ${rel}`);
    }

    if (rel.startsWith('apps/api/src/') && !isTestFile(rel) && /x-org-id/i.test(content)) {
      errors.push(`Forbidden X-Org-Id header reference in API runtime: ${rel}`);
    }

    if (
      !isTestFile(rel) &&
      !rel.endsWith('coa-seed.ts') &&
      /(['"])((19|20)\d{2}-\d{2}-\d{2}|FY\d{4}-\d{2})\1/.test(content)
    ) {
      errors.push(`Hardcoded date or fiscal year string in non-test source: ${rel}`);
    }
  }
}

export function checkRepoStandards(root = ROOT) {
  const errors = [];

  for (const scanRoot of SCAN_ROOTS) {
    const dir = join(root, scanRoot);

    if (existsSync(dir)) {
      walk(root, dir, errors);
    }
  }

  return errors;
}

function main() {
  const errors = checkRepoStandards(ROOT);

  if (errors.length > 0) {
    process.stderr.write(`Structure standards check FAILED (${errors.length} violation(s)):\n`);

    for (const err of errors) {
      process.stderr.write(`  - ${err}\n`);
    }

    process.exit(1);
  }

  process.stdout.write(
    `Structure standards check PASSED (source <=${MAX_SOURCE_LINES}L, tests <=${MAX_TEST_LINES}L, kebab-case, zero any/console.log///, zero route try/catch, zero raw nominals, zero ts/eslint suppressions, comments <=${MAX_COMMENT_WORDS} words).\n`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
