import type { JObj } from './values';

/** A Java exception raised by the user's program (or a compile-time mistake found while running). */
export class JavaThrow extends Error {
  constructor(
    public type: string,
    public msg: string,
    /** True for mistakes Java's compiler would have refused to build. */
    public compile = false,
    /** The exception object, once the program created or caught it. */
    public obj: JObj | null = null,
  ) {
    super(msg);
  }
}

/** Stops the run on purpose: step limit, time limit, or System.exit. */
export class Stop extends Error {
  constructor(public reason: 'steps' | 'ops' | 'exit') {
    super(reason);
  }
}

export function throwJava(type: string, msg: string): never {
  throw new JavaThrow(type, msg);
}

export function compileFail(msg: string): never {
  throw new JavaThrow('CompileError', msg, true);
}
