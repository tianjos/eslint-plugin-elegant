import {
  AST_NODE_TYPES,
  ParserServicesWithTypeInformation,
  TSESTree,
} from '@typescript-eslint/utils';

const ITERATIONS = new Set([
  'every',
  'filter',
  'find',
  'flatMap',
  'forEach',
  'map',
  'reduce',
  'some',
]);

const CHUNK = /^(chunk|batch|page)$|(Chunk|Batch|Page)$/;
const CHUNKS = /(chunks|chunked|batches|pages)$/i;
const CHUNKING = /chunk|batches|pages/i;
const CONSTANT = /^[A-Z][A-Z0-9_]*$/;

export type IterationCall = TSESTree.CallExpression & {
  callee: TSESTree.MemberExpression;
};

const nameOf = (node: TSESTree.Node | undefined): string => {
  switch (node?.type) {
    case AST_NODE_TYPES.Identifier:
      return node.name;
    case AST_NODE_TYPES.MemberExpression:
      return nameOf(node.property);
    default:
      return '';
  }
};

const awaited = (node: TSESTree.Node): TSESTree.Node =>
  node.type === AST_NODE_TYPES.AwaitExpression ? node.argument : node;

const bindingOf = (
  left: TSESTree.ForOfStatement['left'],
): TSESTree.Node | undefined =>
  left.type === AST_NODE_TYPES.VariableDeclaration
    ? left.declarations[0]?.id
    : left;

const encloses = (outer: TSESTree.Node, inner: TSESTree.Node): boolean =>
  outer.range[0] <= inner.range[0] && inner.range[1] <= outer.range[1];

const isChunked = (
  item: TSESTree.Node | undefined,
  iterable: TSESTree.Node,
): boolean => {
  if (CHUNK.test(nameOf(item))) {
    return true;
  }

  return iterable.type === AST_NODE_TYPES.CallExpression
    ? CHUNKING.test(nameOf(iterable.callee))
    : CHUNKS.test(nameOf(iterable));
};

const isObjectListing = (
  node: TSESTree.Node,
): node is TSESTree.CallExpression =>
  node.type === AST_NODE_TYPES.CallExpression &&
  node.callee.type === AST_NODE_TYPES.MemberExpression &&
  nameOf(node.callee.object) === 'Object';

const readsLength = (node: TSESTree.Expression | null): boolean =>
  node?.type === AST_NODE_TYPES.BinaryExpression &&
  [node.left, node.right].some((side) =>
    ['length', 'size'].includes(nameOf(side)),
  );

/**
 * Tells the loops whose number of turns follows the data from the ones whose
 * number is known when the code is written or bounded by design: a constant
 * list, a walk over chunks, a retry, a pagination. Only the first kind turns
 * one query into thousands.
 */
export class PerItemLoops {
  constructor(private readonly services: ParserServicesWithTypeInformation) {}

  /** Whether the node is in the part of the loop that runs once per item. */
  repeats(loop: TSESTree.Node, node: TSESTree.Node): boolean {
    switch (loop.type) {
      case AST_NODE_TYPES.ForOfStatement:
        return (
          encloses(loop.body, node) &&
          this.followsData(bindingOf(loop.left), loop.right)
        );
      case AST_NODE_TYPES.ForStatement:
        return (
          encloses(loop.body, node) &&
          readsLength(loop.test) &&
          loop.update?.type === AST_NODE_TYPES.UpdateExpression
        );
      default:
        return (
          loop.type === AST_NODE_TYPES.ForInStatement &&
          encloses(loop.body, node)
        );
    }
  }

  /** `rows.map(...)` and its siblings, over anything that can be iterated. */
  isIteration(call: TSESTree.CallExpression): call is IterationCall {
    return (
      call.callee.type === AST_NODE_TYPES.MemberExpression &&
      ITERATIONS.has(nameOf(call.callee)) &&
      this.isIterable(call.callee.object)
    );
  }

  repeatsCallback(call: IterationCall): boolean {
    const [callback] = call.arguments;
    const item =
      callback !== undefined && 'params' in callback
        ? callback.params[nameOf(call.callee) === 'reduce' ? 1 : 0]
        : undefined;

    return this.followsData(item, call.callee.object);
  }

  private followsData(
    item: TSESTree.Node | undefined,
    iterable: TSESTree.Node,
  ): boolean {
    return !isChunked(item, awaited(iterable)) && !this.isConstant(iterable);
  }

  private isConstant(node: TSESTree.Node): boolean {
    if (isObjectListing(node)) {
      return CONSTANT.test(nameOf(node.arguments[0]));
    }

    if (node.type === AST_NODE_TYPES.ArrayExpression) {
      return node.elements.every(
        (element) => element?.type !== AST_NODE_TYPES.SpreadElement,
      );
    }

    return CONSTANT.test(nameOf(node)) || this.isTuple(node);
  }

  private isTuple(node: TSESTree.Node): boolean {
    return this.services.program
      .getTypeChecker()
      .isTupleType(this.services.getTypeAtLocation(node));
  }

  private isIterable(node: TSESTree.Node): boolean {
    return this.services
      .getTypeAtLocation(node)
      .getNonNullableType()
      .getProperties()
      .some((property) => property.name.startsWith('__@iterator'));
  }
}
