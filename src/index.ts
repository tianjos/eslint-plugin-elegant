import type { TSESLint } from '@typescript-eslint/utils';
import noAnemicType from './rules/no-anemic-type';
import noAnonymousParamType from './rules/no-anonymous-param-type';
import noAnyReturn from './rules/no-any-return';
import noBareCollection from './rules/no-bare-collection';
import maxClassDependencies from './rules/max-class-dependencies';
import maxMethodLines from './rules/max-method-lines';
import maxParams from './rules/max-params';
import maxClassFields from './rules/max-class-fields';
import maxReturns from './rules/max-returns';
import maxClassMethods from './rules/max-class-methods';
import noBooleanParam from './rules/no-boolean-param';
import noCollectionInternals from './rules/no-collection-internals';
import noCommentsInFunctionBody from './rules/no-comments-in-function-body';
import noElseAfterThrow from './rules/no-else-after-throw';
import noGettersSetters from './rules/no-getters-setters';
import noInstanceof from './rules/no-instanceof';
import noInterpolatedLogMessage from './rules/no-interpolated-log-message';
import noIoInLoop from './rules/no-io-in-loop';
import noLogicInConstructor from './rules/no-logic-in-constructor';
import noNull from './rules/no-null';
import noGenericError from './rules/no-generic-error';
import noNullReturn from './rules/no-null-return';
import noSelfMutation from './rules/no-self-mutation';
import noPrimitiveObsession from './rules/no-primitive-obsession';
import noPropertyAlias from './rules/no-property-alias';
import noPropertyDestructuring from './rules/no-property-destructuring';
import noPublicMutableProps from './rules/no-public-mutable-props';
import noStaticMembers from './rules/no-static-members';
import noTrivialConstant from './rules/no-trivial-constant';
import noTypeAssertion from './rules/no-type-assertion';

// require() of a JSON file yields `any`, so there is no honest type to reach
// for here. Importing it instead would put package.json inside the emitted
// tree and move dist/index.js, which the "exports" map pins.
// eslint-disable-next-line elegant/no-type-assertion
const { name, version } = require('../package.json') as {
  name: string;
  version: string;
};

const rules = {
  'no-any-return': noAnyReturn,
  'no-boolean-param': noBooleanParam,
  'max-class-methods': maxClassMethods,
  'max-class-dependencies': maxClassDependencies,
  'max-class-fields': maxClassFields,
  'no-type-assertion': noTypeAssertion,
  'no-null-return': noNullReturn,
  'no-public-mutable-props': noPublicMutableProps,
  'no-logic-in-constructor': noLogicInConstructor,
  'no-getters-setters': noGettersSetters,
  'no-instanceof': noInstanceof,
  'no-static-members': noStaticMembers,
  'no-null': noNull,
  'no-comments-in-function-body': noCommentsInFunctionBody,
  'no-else-after-throw': noElseAfterThrow,
  'no-interpolated-log-message': noInterpolatedLogMessage,
  'max-returns': maxReturns,
  'no-property-alias': noPropertyAlias,
  'no-property-destructuring': noPropertyDestructuring,
  'no-anonymous-param-type': noAnonymousParamType,
  'no-self-mutation': noSelfMutation,
  'no-generic-error': noGenericError,
  'max-method-lines': maxMethodLines,
  'max-params': maxParams,
  'no-primitive-obsession': noPrimitiveObsession,
  'no-bare-collection': noBareCollection,
  'no-collection-internals': noCollectionInternals,
  'no-trivial-constant': noTrivialConstant,
  'no-anemic-type': noAnemicType,
  'no-io-in-loop': noIoInLoop,
};

type Plugin = {
  meta: { name: string; version: string };
  rules: typeof rules;
  configs: Record<string, TSESLint.FlatConfig.Config>;
  /**
   * Self-reference so the package resolves identically whether consumers reach
   * it via `require('...')`, `require('...').default`, or an ESM
   * `import elegant from '...'`. This sidesteps the CJS/ESM interop hazard.
   */
  default?: Plugin;
};

const plugin: Plugin = {
  meta: { name, version },
  rules,
  configs: {},
};

plugin.configs.recommended = {
  name: 'elegant/recommended',
  plugins: { elegant: plugin },
  rules: {
    'elegant/no-any-return': 'error',
    'elegant/no-boolean-param': 'error',
    'elegant/max-class-methods': ['warn', { max: 10 }],
    'elegant/max-class-dependencies': ['warn', { max: 4 }],
    'elegant/max-class-fields': ['warn', { max: 5 }],
    'elegant/max-returns': ['warn', { max: 3 }],
    'elegant/no-type-assertion': 'error',
    'elegant/no-null-return': 'error',
    'elegant/no-public-mutable-props': 'error',
    'elegant/no-logic-in-constructor': 'error',
    'elegant/no-getters-setters': 'error',
    'elegant/no-instanceof': 'error',
    'elegant/no-static-members': 'error',
    'elegant/no-null': 'error',
    'elegant/no-comments-in-function-body': 'error',
    'elegant/no-else-after-throw': 'error',
    'elegant/no-interpolated-log-message': 'error',
    'elegant/no-property-alias': 'error',
    'elegant/no-property-destructuring': 'error',
    'elegant/no-anonymous-param-type': ['error', { minMembers: 2 }],
    'elegant/no-self-mutation': 'error',
    'elegant/no-generic-error': 'error',
    'elegant/max-method-lines': ['warn', { max: 50 }],
    'elegant/max-params': ['warn', { max: 3 }],
    'elegant/no-primitive-obsession': 'error',
    'elegant/no-bare-collection': 'error',
    'elegant/no-collection-internals': 'error',
    'elegant/no-trivial-constant': 'error',
    'elegant/no-anemic-type': ['warn', { minFunctions: 2 }],
    'no-else-return': ['error', { allowElseIf: false }],
  },
};

/**
 * The four rules that carry most of the friction on code that already exists.
 * Each encodes a defensible position whose boundary this plugin cannot see —
 * a comment that wants to be a function, a logging convention already chosen,
 * `null` as the wire format of a column, an assertion widening a type — so on
 * a mature codebase they report by the thousand. `recommended` keeps them at
 * `error` on purpose; `starter` is the door in.
 */
const NOISIEST: TSESLint.FlatConfig.Rules = {
  'elegant/no-comments-in-function-body': 'off',
  'elegant/no-interpolated-log-message': 'warn',
  'elegant/no-null': 'warn',
  'elegant/no-type-assertion': 'warn',
};

/**
 * Every rule `recommended` carries, with the four heaviest demoted so the
 * first run on an existing codebase produces a list somebody can work through.
 * Promote them back one at a time; see "Adopting on an existing codebase".
 */
plugin.configs.starter = {
  name: 'elegant/starter',
  plugins: { elegant: plugin },
  rules: {
    ...plugin.configs.recommended.rules,
    ...NOISIEST,
  },
};

/**
 * The rules that read types, which every other config leaves out. Without type
 * information in `parserOptions` they cannot run at all, and ESLint fails on
 * the first file, so a project opts in on top of a preset once its parser is
 * set up for it.
 */
plugin.configs.typed = {
  name: 'elegant/typed',
  plugins: { elegant: plugin },
  rules: {
    'elegant/no-io-in-loop': 'error',
  },
};

/**
 * Every rule this plugin ships, off. For files nobody writes by hand: a
 * migration the TypeORM CLI scaffolds, a build script that talks to an
 * operator through `console`. Derived from `rules` here rather than listed in
 * the consumer's config, so a rule added in a later version arrives already
 * silent in those files instead of reporting on generated code.
 */
plugin.configs.off = {
  name: 'elegant/off',
  plugins: { elegant: plugin },
  rules: Object.fromEntries(
    Object.keys(rules).map((rule) => [`elegant/${rule}`, 'off']),
  ),
};

/**
 * The rules a spec legitimately trips, off — and only those.
 *
 * Which ones those are is a measurement, not a taste: over the corpus in
 * "Adopting on an existing codebase", these thirteen are the rules that fire
 * inside test files, each for a reason that holds there and nowhere else. A
 * mock has to assert a type over a partial object, a fixture mirrors a
 * nullable column, `make*(withRefunds: true)` names the scenario under test,
 * and a spec narrates. A spec asserts what a value object
 * unwraps to, `Competence.create('2026-04').toString()`, which is how a value
 * object is tested, and a fixture builds the arrays a repository returns and an
 * assertion picks them apart: `expect(rows[0])`. A spec names the dates its
 * scenario happens on, `const OCTOBER = Competence.create('2026-10')`. It
 * also seeds its rows one insert at a time, over the handful it needs.
 *
 * The rules kept out of this list are kept out on purpose. `max-class-fields`,
 * `max-returns`, `no-static-members` and the rest report zero times in specs
 * on that corpus, so turning them off buys nothing and costs the report on the
 * day a spec finally earns one.
 */
plugin.configs.tests = {
  name: 'elegant/tests',
  plugins: { elegant: plugin },
  rules: {
    'elegant/no-comments-in-function-body': 'off',
    'elegant/no-type-assertion': 'off',
    'elegant/no-null': 'off',
    'elegant/no-null-return': 'off',
    'elegant/no-generic-error': 'off',
    'elegant/no-boolean-param': 'off',
    'elegant/no-anonymous-param-type': 'off',
    'elegant/max-params': 'off',
    'elegant/no-primitive-obsession': 'off',
    'elegant/no-bare-collection': 'off',
    'elegant/no-collection-internals': 'off',
    'elegant/no-trivial-constant': 'off',
    'elegant/no-io-in-loop': 'off',
  },
};

plugin.default = plugin;

export = plugin;
