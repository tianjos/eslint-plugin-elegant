import {
  AST_NODE_TYPES,
  ParserServicesWithTypeInformation,
  TSESTree,
} from '@typescript-eslint/utils';
import { closestAncestor } from './ancestors';
import { names, packageOf } from './ioBoundary';
import { IoReach } from './ioReach';
import { PerItemLoops } from './perItemLoop';

const FUNCTIONS = new Set<AST_NODE_TYPES>([
  AST_NODE_TYPES.ArrowFunctionExpression,
  AST_NODE_TYPES.FunctionDeclaration,
  AST_NODE_TYPES.FunctionExpression,
]);

/**
 * Where a call sits relative to the loops around it. A callback is taken to run
 * where it is handed over, so the walk climbs through `retry(() => ...)` and
 * `limit(() => ...)`, and stops at a function that is only declared.
 */
export class CallSites {
  constructor(
    private readonly services: ParserServicesWithTypeInformation,
    private readonly loops: PerItemLoops,
    private readonly reach: IoReach,
  ) {}

  /** The callbacks between the call and its loop, or `undefined` outside one. */
  wrappers(
    node: TSESTree.Node,
  ): readonly TSESTree.CallExpression[] | undefined {
    const edge = closestAncestor(
      node,
      (candidate) =>
        FUNCTIONS.has(candidate.type) || this.loops.repeats(candidate, node),
    );

    if (edge === undefined || !FUNCTIONS.has(edge.type)) {
      return edge === undefined ? undefined : [];
    }

    const host = this.hostOf(edge.parent, edge);

    return host === undefined ? undefined : this.wrappersFrom(host);
  }

  /** Whether one of these packages declares the call. */
  isDeclaredBy(
    packages: readonly string[],
    call: TSESTree.CallExpression,
  ): boolean {
    const declaration = this.services.program
      .getTypeChecker()
      .getResolvedSignature(
        this.services.esTreeNodeToTSNodeMap.get(call),
      )?.declaration;

    return declaration !== undefined && names(packages, packageOf(declaration));
  }

  private wrappersFrom(
    host: TSESTree.CallExpression,
  ): readonly TSESTree.CallExpression[] | undefined {
    if (!this.loops.isIteration(host)) {
      const outer = this.wrappers(host);

      return outer === undefined ? undefined : [host, ...outer];
    }

    return this.loops.repeatsCallback(host) ? [] : this.wrappers(host);
  }

  /**
   * The call a function is an argument of. One that does I/O itself is not a
   * host: `em.transaction(...)` is reported in place of what it runs.
   */
  private hostOf(
    host: TSESTree.Node | null | undefined,
    fn: TSESTree.Node,
  ): TSESTree.CallExpression | undefined {
    if (
      host?.type !== AST_NODE_TYPES.CallExpression ||
      !host.arguments.some((argument) => argument === fn)
    ) {
      return undefined;
    }

    return this.reach.ofCall(this.services.esTreeNodeToTSNodeMap.get(host))
      .size === 0
      ? host
      : undefined;
  }
}
