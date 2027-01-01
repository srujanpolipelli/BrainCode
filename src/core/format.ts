const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c]);
}

const KEYWORDS = new Set([
  'public', 'private', 'protected', 'static', 'void', 'int', 'boolean', 'class', 'new', 'if', 'else',
  'for', 'while', 'return', 'break', 'continue', 'true', 'false', 'null', 'this', 'throw', 'import',
  'final', 'double', 'long', 'char',
]);

/** Very small Java highlighter: enough for readable teaching code, no dependencies. */
export function highlightJava(line: string): string {
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*")|(\b\d+\b)|([A-Za-z_]\w*)|(\s+)|([\s\S])/g;
  let out = '';
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const [tok, comment, str, num, ident] = m;
    if (comment) out += `<span class="tk-c">${esc(tok)}</span>`;
    else if (str) out += `<span class="tk-s">${esc(tok)}</span>`;
    else if (num) out += `<span class="tk-n">${esc(tok)}</span>`;
    else if (ident) {
      const after = line.slice(m.index + tok.length).trimStart()[0];
      if (KEYWORDS.has(tok)) out += `<span class="tk-k">${tok}</span>`;
      else if (after === '(') out += `<span class="tk-f">${tok}</span>`;
      else if (/^[A-Z]/.test(tok)) out += `<span class="tk-t">${tok}</span>`;
      else out += esc(tok);
    } else out += esc(tok);
  }
  return out;
}

/** Escapes text and turns `code` into <code>code</code>. */
export function formatNote(text: string): string {
  return esc(text).replace(/`([^`]+)`/g, '<code>$1</code>');
}
