import {
  AST_NODE_TYPES,
  ESLintUtils,
  TSESTree,
} from '@typescript-eslint/utils';
import type * as ts from 'typescript';
import { CallSites } from '../utils/callSite';
import { createRule } from '../utils/createRule';
import { IoBoundary, IoKind } from '../utils/ioBoundary';
import { IoReach } from '../utils/ioReach';
import { PerItemLoops } from '../utils/perItemLoop';

type Packages = {
  query?: string[];
  external?: string[];
  limiters?: string[];
};
type Options = [Packages];
type MessageIds = 'externalInLoop' | 'queryInLoop';

const QUERY = ['pg', 'typeorm'];
const EXTERNAL = ['@nestjs/axios', '@smithy', 'axios', 'undici'];
const LIMITERS = ['bottleneck', 'p-limit', 'p-queue'];

const REFERENCES = new Set<AST_NODE_TYPES>([
  AST_NODE_TYPES.Identifier,
  AST_NODE_TYPES.MemberExpression,
]);

const calleeOf = (node: TSESTree.Node): TSESTree.Node =>
  node.type === AST_NODE_TYPES.CallExpression ? node.callee : node;

const reaches = new WeakMap<ts.Program, Map<string, IoReach>>();

/**
 * One reach per program and set of packages, shared by every file of a lint
 * run. A method called from forty files is read once.
 */
const reachOf = (
  program: ts.Program,
  packages: Record<IoKind, string[]>,
): IoReach => {
  const key = JSON.stringify(packages);
  const known = reaches.get(program) ?? new Map<string, IoReach>();
  const checker = program.getTypeChecker();
  const reach =
    known.get(key) ?? new IoReach(checker, new IoBoundary(checker, packages));

  reaches.set(program, known.set(key, reach));

  return reach;
};

export default createRule<Options, MessageIds>({
  name: 'no-io-in-loop',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow queries and external calls that run once per item of a loop, including the ones hidden in the methods it calls.',
    },
    messages: {
      queryInLoop:
        '`{{call}}` queries the database once per item, so the cost grows with the data. Resolve the whole batch in one statement outside the loop; a batch version that repeats this call inside is the same loop.',
      externalInLoop:
        '`{{call}}` calls an external service once per item, so the cost grows with the data. Use its batch endpoint; if it has none, run the calls under a concurrency limiter or enqueue one message per item.',
    },
    schema: [
      {
        type: 'object',
        properties: {
          query: { type: 'array', items: { type: 'string' } },
          external: { type: 'array', items: { type: 'string' } },
          limiters: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
  },
  defaultOptions: [{}],
  create(context, [{ query = [], external = [], limiters = [] }]) {
    const services = ESLintUtils.getParserServices(context);
    const nodes = services.esTreeNodeToTSNodeMap;
    const reach = reachOf(services.program, {
      query: [...QUERY, ...query],
      external: [...EXTERNAL, ...external],
    });
    const loops = new PerItemLoops(services);
    const sites = new CallSites(services, loops, reach);
    const throttles = [...LIMITERS, ...limiters];

    const report = (node: TSESTree.Node, kinds: ReadonlySet<IoKind>): void => {
      if (kinds.size > 0) {
        context.report({
          node,
          messageId: kinds.has('external') ? 'externalInLoop' : 'queryInLoop',
          data: { call: context.sourceCode.getText(calleeOf(node)) },
        });
      }
    };

    return {
      CallExpression(node): void {
        const [callback] = node.arguments;
        const wrappers = sites.wrappers(node);

        if (
          callback !== undefined &&
          REFERENCES.has(callback.type) &&
          loops.isIteration(node) &&
          loops.repeatsCallback(node)
        ) {
          report(callback, reach.ofReference(nodes.get(callback)));
        }

        if (wrappers === undefined) {
          return;
        }

        const kinds = reach.ofCall(nodes.get(node));

        if (
          !kinds.has('external') ||
          !wrappers.some((wrapper) => sites.isDeclaredBy(throttles, wrapper))
        ) {
          report(node, kinds);
        }
      },
    };
  },
});
