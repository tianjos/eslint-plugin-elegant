import * as ts from 'typescript';
import { IoBoundary, IoKind } from './ioBoundary';

type Summary = {
  readonly kinds: ReadonlySet<IoKind>;
  readonly callees: ReadonlySet<ts.Node>;
};

/**
 * Follows calls into the methods they run, across files, to find the I/O a call
 * site does not show. `ledger.record(em, row)` looks like arithmetic until
 * somebody opens `record`.
 *
 * Each body is read once and summarised as what it waits on plus what it calls,
 * and reachability is walked over those summaries. Caching the answer per
 * method instead would freeze a partial one for methods that call each other.
 *
 * An interface or abstract method has no body, so the walk ends there.
 */
export class IoReach {
  private readonly summaries = new Map<ts.Node, Summary>();
  private readonly reached = new Map<ts.Node, ReadonlySet<IoKind>>();

  constructor(
    private readonly checker: ts.TypeChecker,
    private readonly boundary: IoBoundary,
  ) {}

  ofCall(call: ts.CallExpression): ReadonlySet<IoKind> {
    const kind = this.boundary.crossedBy(call);

    if (kind !== undefined) {
      return new Set([kind]);
    }

    const body = this.bodyOf(
      this.checker.getResolvedSignature(call)?.declaration,
    );

    return body === undefined ? new Set() : this.ofBody(body);
  }

  /** What runs when a function is handed over by name, as in `rows.map(load)`. */
  ofReference(reference: ts.Node): ReadonlySet<IoKind> {
    const [signature] = this.checker
      .getTypeAtLocation(reference)
      .getCallSignatures();
    const body = this.bodyOf(signature?.declaration);

    return body === undefined ? new Set() : this.ofBody(body);
  }

  private ofBody(body: ts.Node): ReadonlySet<IoKind> {
    const known = this.reached.get(body);

    if (known !== undefined) {
      return known;
    }

    const visited = new Set([body]);
    const kinds = new Set<IoKind>();

    for (const current of visited) {
      const summary = this.summaryOf(current);
      summary.kinds.forEach((kind) => kinds.add(kind));
      summary.callees.forEach((callee) => visited.add(callee));
    }

    this.reached.set(body, kinds);

    return kinds;
  }

  private summaryOf(body: ts.Node): Summary {
    const known = this.summaries.get(body);

    if (known !== undefined) {
      return known;
    }

    const summary = this.read(body);
    this.summaries.set(body, summary);

    return summary;
  }

  private read(body: ts.Node): Summary {
    const kinds = new Set<IoKind>();
    const callees = new Set<ts.Node>();

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const kind = this.boundary.crossedBy(node);
        const callee = this.bodyOf(
          this.checker.getResolvedSignature(node)?.declaration,
        );

        if (kind !== undefined) {
          kinds.add(kind);
        } else if (callee !== undefined) {
          callees.add(callee);
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(body);

    return { kinds, callees };
  }

  /**
   * An overloaded method resolves to one of its signatures, which carries no
   * body, so the implementation is looked up among its sibling declarations.
   */
  private bodyOf(declaration: ts.Node | undefined): ts.Node | undefined {
    if (declaration === undefined || !ts.isFunctionLike(declaration)) {
      return undefined;
    }

    const siblings =
      declaration.name === undefined
        ? []
        : (this.checker.getSymbolAtLocation(declaration.name)?.declarations ??
          []);

    return [declaration, ...siblings]
      .map((candidate) => ('body' in candidate ? candidate.body : undefined))
      .find((body): body is ts.Node => body !== undefined);
  }
}
