/**
 * Finds the 0-based line index of a piece of Java code.
 * Whole-line matches (ignoring indentation) win over partial matches.
 * Use `nth` when the same line appears more than once.
 */
export function lineFinder(code: string) {
  const lines = code.split('\n');
  return (text: string, nth = 0): number => {
    const exact: number[] = [];
    const partial: number[] = [];
    lines.forEach((l, i) => {
      if (l.trim() === text) exact.push(i);
      else if (l.includes(text)) partial.push(i);
    });
    const pool = exact.length > 0 ? exact : partial;
    const hit = pool[nth];
    if (hit === undefined) throw new Error(`BrainCode: Java line not found: "${text}" (#${nth})`);
    return hit;
  };
}

export function indent(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((l) => (l.length ? pad + l : l))
    .join('\n');
}

/** Wraps methods in a class that has a main() on top, the way a student would write it. */
export function arrayProgram(cls: string, mainLines: string[], methods: string): string {
  return [
    'import java.util.Arrays;',
    '',
    `public class ${cls} {`,
    '    public static void main(String[] args) {',
    ...mainLines.map((l) => '        ' + l),
    '    }',
    '',
    indent(methods, 4),
    '}',
    '',
  ].join('\n');
}

export function arrayLiteral(values: number[]): string {
  return `int[] arr = {${values.join(', ')}};`;
}
