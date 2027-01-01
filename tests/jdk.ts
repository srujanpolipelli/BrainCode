import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** True when a JDK (javac and java) is installed, so tests can compare BrainCode with the real thing. */
export function hasJdk(): boolean {
  try {
    execFileSync('javac', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const dirs: string[] = [];

/** Compiles and runs a program with the real JDK and returns what it printed to standard output. */
export function runReal(code: string, input = ''): string {
  const dir = mkdtempSync(join(tmpdir(), 'braincode-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'Main.java'), code);
  execFileSync('javac', ['-d', dir, join(dir, 'Main.java')], { stdio: 'pipe' });
  return execFileSync('java', ['-cp', dir, 'Main'], { encoding: 'utf8', input }).replace(/\r\n/g, '\n');
}

export function cleanupReal(): void {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
}
