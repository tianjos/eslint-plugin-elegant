import * as ts from 'typescript';

export type IoKind = 'external' | 'query';

export type IoPackages = Readonly<Record<IoKind, readonly string[]>>;

const PACKAGE = /^.*\/node_modules\/(?:@types\/)?((?:@[^/]+\/)?[^/]+)\//;

const ASYNC_TYPES = new Set(['Observable', 'Promise']);

/**
 * The npm package a declaration ships in, or `undefined` for the project's own
 * code. The last `node_modules` segment is the one that counts, which is what
 * makes pnpm's nested store read the same as a flat install.
 */
export const packageOf = (declaration: ts.Node): string | undefined =>
  PACKAGE.exec(declaration.getSourceFile().fileName)?.[1];

/**
 * Whether a list of packages names this one, either in full (`typeorm`) or by
 * its scope (`@smithy`, which covers every package under it).
 */
export const names = (
  packages: readonly string[],
  candidate: string | undefined,
): boolean =>
  candidate !== undefined &&
  packages.some(
    (name) => candidate === name || candidate.startsWith(`${name}/`),
  );

/**
 * The edge where a program stops computing and starts waiting on something
 * else, told by where a call is declared rather than by what it is named. A
 * repository method called `load` and a parser method called `load` read alike;
 * only one of them is declared by a database driver.
 */
export class IoBoundary {
  constructor(
    private readonly checker: ts.TypeChecker,
    private readonly packages: IoPackages,
  ) {}

  /**
   * What the call itself waits on. A driver also declares calls that do no
   * I/O, `em.create(row)` among them, so only the asynchronous ones count.
   */
  crossedBy(call: ts.CallExpression): IoKind | undefined {
    const signature = this.checker.getResolvedSignature(call);
    const declaration = signature?.declaration;

    if (signature === undefined || declaration === undefined) {
      return undefined;
    }

    if (this.isGlobalFetch(call, declaration)) {
      return 'external';
    }

    return this.isAsync(signature)
      ? this.kindOf(packageOf(declaration))
      : undefined;
  }

  private kindOf(name: string | undefined): IoKind | undefined {
    if (names(this.packages.query, name)) {
      return 'query';
    }

    return names(this.packages.external, name) ? 'external' : undefined;
  }

  private isAsync(signature: ts.Signature): boolean {
    const symbol = this.checker.getReturnTypeOfSignature(signature).getSymbol();

    return symbol !== undefined && ASYNC_TYPES.has(symbol.name);
  }

  private isGlobalFetch(call: ts.CallExpression, declaration: ts.Node): boolean {
    return (
      ts.isIdentifier(call.expression) &&
      call.expression.text === 'fetch' &&
      declaration.getSourceFile().isDeclarationFile
    );
  }
}
