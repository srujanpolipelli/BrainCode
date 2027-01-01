/** Error in the user's program that stops it before it runs (syntax, or a feature BrainCode does not support yet). */
export class CompileError extends Error {
  constructor(
    message: string,
    public line: number,
  ) {
    super(message);
  }
}

export type TokKind = 'id' | 'kw' | 'int' | 'long' | 'double' | 'char' | 'string' | 'op' | 'eof';

export interface Tok {
  k: TokKind;
  s: string;
  v?: number | string;
  line: number;
  start: number;
  end: number;
}

const KEYWORDS = new Set([
  'abstract', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'continue', 'default', 'do',
  'double', 'else', 'enum', 'extends', 'final', 'finally', 'float', 'for', 'if', 'implements', 'import',
  'instanceof', 'int', 'interface', 'long', 'new', 'package', 'private', 'protected', 'public', 'return',
  'short', 'static', 'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'try', 'void',
  'volatile', 'while', 'true', 'false', 'null',
]);

const MULTI_OPS = [
  '>>>=', '<<=', '>>=', '>>>', '...', '->', '::', '++', '--', '&&', '||', '==', '!=', '<=', '>=',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>',
];
const SINGLE_OPS = '+-*/%=<>!~?:;,.(){}[]&|^@';

const ESCAPES: Record<string, number> = { n: 10, t: 9, r: 13, b: 8, f: 12, '0': 0, '\\': 92, '"': 34, "'": 39 };

export function lex(src: string): Tok[] {
  const toks: Tok[] = [];
  const n = src.length;
  let i = 0;
  let line = 0;
  const fail = (msg: string): never => {
    throw new CompileError(msg, line);
  };

  const readEscape = (): number => {
    // src[i] is the character after the backslash
    const c = src[i];
    if (c === 'u') {
      const hex = src.slice(i + 1, i + 5);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('Illegal unicode escape.');
      i += 5;
      return parseInt(hex, 16);
    }
    if (c in ESCAPES) {
      i++;
      return ESCAPES[c];
    }
    return fail(`Illegal escape character '\\${c ?? ''}'.`);
  };

  while (i < n) {
    const c = src[i];
    if (c === '\n') {
      line++;
      i++;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line++;
        i++;
      }
      if (i >= n) fail('A comment is never closed (missing */).');
      i += 2;
      continue;
    }

    const start = i;

    if (/[A-Za-z_$]/.test(c)) {
      while (i < n && /[\w$]/.test(src[i])) i++;
      const s = src.slice(start, i);
      toks.push({ k: KEYWORDS.has(s) ? 'kw' : 'id', s, line, start, end: i });
      continue;
    }

    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      if (c === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        i += 2;
        while (i < n && /[0-9a-fA-F_]/.test(src[i])) i++;
        const digits = src.slice(start + 2, i).replace(/_/g, '');
        const isLong = src[i] === 'L' || src[i] === 'l';
        if (isLong) i++;
        const val = parseInt(digits, 16);
        toks.push({ k: isLong ? 'long' : 'int', s: src.slice(start, i), v: isLong ? val : val | 0, line, start, end: i });
        continue;
      }
      let isDouble = false;
      while (i < n && /[0-9_]/.test(src[i])) i++;
      if (src[i] === '.' && /[0-9]/.test(src[i + 1] ?? '')) {
        isDouble = true;
        i++;
        while (i < n && /[0-9_]/.test(src[i])) i++;
      }
      if ((src[i] === 'e' || src[i] === 'E') && /[0-9]|[+-][0-9]/.test(src.slice(i + 1, i + 3))) {
        isDouble = true;
        i += 2;
        while (i < n && /[0-9]/.test(src[i])) i++;
      }
      const text = src.slice(start, i).replace(/_/g, '');
      let kind: TokKind = isDouble ? 'double' : 'int';
      if (src[i] === 'L' || src[i] === 'l') {
        kind = 'long';
        i++;
      } else if (/[fFdD]/.test(src[i] ?? '') && !/[\w$]/.test(src[i + 1] ?? '')) {
        kind = 'double';
        i++;
      }
      const val = Number(text);
      if (kind === 'int' && val > 2147483648) fail(`The integer number ${text} is too large for an int. Add L to make it a long.`);
      toks.push({ k: kind, s: src.slice(start, i), v: val, line, start, end: i });
      continue;
    }

    if (c === '"') {
      i++;
      let s = '';
      while (i < n && src[i] !== '"') {
        if (src[i] === '\n') fail('A string is not closed (missing ").');
        if (src[i] === '\\') {
          i++;
          s += String.fromCharCode(readEscape());
        } else s += src[i++];
      }
      if (i >= n) fail('A string is not closed (missing ").');
      i++;
      toks.push({ k: 'string', s: src.slice(start, i), v: s, line, start, end: i });
      continue;
    }

    if (c === "'") {
      i++;
      let code: number;
      if (src[i] === '\\') {
        i++;
        code = readEscape();
      } else if (i < n && src[i] !== "'" && src[i] !== '\n') {
        code = src.charCodeAt(i++);
      } else return fail('A character literal needs exactly one character, like \'a\'.');
      if (src[i] !== "'") fail('A character literal needs exactly one character, like \'a\'. Use double quotes for text.');
      i++;
      toks.push({ k: 'char', s: src.slice(start, i), v: code, line, start, end: i });
      continue;
    }

    const op = MULTI_OPS.find((o) => src.startsWith(o, i));
    if (op) {
      i += op.length;
      toks.push({ k: 'op', s: op, line, start, end: i });
      continue;
    }
    if (SINGLE_OPS.includes(c)) {
      i++;
      toks.push({ k: 'op', s: c, line, start, end: i });
      continue;
    }
    fail(`Unexpected character '${c}'.`);
  }
  toks.push({ k: 'eof', s: 'the end of the file', line, start: n, end: n });
  return toks;
}
