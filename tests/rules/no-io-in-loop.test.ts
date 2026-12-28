import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from '../../src/rules/no-io-in-loop';
import { typedProject } from '../support/typedProject';

const ruleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      project: './tsconfig.json',
      tsconfigRootDir: typedProject(),
    },
  },
});

const PRELUDE = `
  import axios from 'axios';
  import pLimit from 'p-limit';
  import { Client } from 'pg';
  import { put } from '@acme/store';
  import { EntityManager } from 'typeorm';
  import { Ledger, Port } from './ledger';
  declare const em: EntityManager;
  declare const client: Client;
  declare const ledger: Ledger;
  declare const port: Port;
  declare const rows: string[];
  declare const batch: string[];
  declare const pages: string[][];
  declare const chunked: (all: string[]) => string[][];
  declare const retry: <T>(run: () => Promise<T>) => Promise<T>;
  const limit = pLimit(7);
`;

const program = (body: string): string =>
  `${PRELUDE}\nexport async function run() {\n${body}\n}`;

const query = [{ messageId: 'queryInLoop' as const }];
const external = [{ messageId: 'externalInLoop' as const }];

ruleTester.run('no-io-in-loop', rule, {
  valid: [
    {
      name: 'one statement for the whole batch',
      code: program('await ledger.recordMany(em, rows);'),
    },
    {
      name: 'a loop that only computes',
      code: program('for (const row of rows) { ledger.format(row); em.create(row); }'),
    },
    {
      name: 'a query that produces what the loop walks',
      code: program(
        'for (const row of [await em.query("SELECT")].flat()) { String(row); }',
      ),
    },
    {
      name: 'one query per chunk, named by the loop variable',
      code: program('for (const chunk of chunked(rows)) { await ledger.recordMany(em, chunk); }'),
    },
    {
      name: 'one query per page, named by the iterable',
      code: program('await Promise.all(pages.map((ids) => ledger.recordMany(em, ids)));'),
    },
    {
      name: 'one query per chunk of an awaited chunking',
      code: program('for (const ids of await Promise.resolve(pages)) { String(ids); } for (const ids of await chunked(rows)) { await ledger.recordMany(em, ids); }'),
    },
    {
      name: 'a counter that steps by blocks',
      code: program(
        'for (let i = 0; i < rows.length; i += 500) { await em.query("INSERT", rows.slice(i, i + 500)); }',
      ),
    },
    {
      name: 'a retry, which counts attempts and not items',
      code: program('for (let attempt = 1; attempt <= 3; attempt++) { await em.query("SELECT"); }'),
    },
    {
      name: 'pagination, which ends when the data does',
      code: program('while (await em.query("SELECT")) { await em.query("SELECT"); }'),
    },
    {
      name: 'a list spelled out in the loop',
      code: program("for (const table of ['a', 'b']) { await em.query(table); }"),
    },
    {
      name: 'a tuple, whose length the type fixes',
      code: program(
        "const tables = ['a', 'b'] as const; for (const table of tables) { await em.query(table); }",
      ),
    },
    {
      name: 'a constant list, named as one',
      code: `const TABLES = ['a', 'b'];\n${program('for (const table of TABLES) { await em.query(table); }')}`,
    },
    {
      name: 'an external call under a concurrency limiter',
      code: program('await Promise.all(rows.map((row) => limit(() => axios.get(row))));'),
    },
    {
      name: 'a function declared in the loop and not run there',
      code: program('for (const row of rows) { const later = () => em.query(row); String(later); }'),
    },
    {
      name: 'known limitation: an abstract method has no body to read',
      code: program('for (const row of rows) { await port.send(row); }'),
    },
    {
      name: 'known limitation: a while that drains a queue',
      code: program('while (rows.length > 0) { await em.query(String(rows.pop())); }'),
    },
    {
      name: 'a package left out of the options',
      code: program('for (const row of rows) { await put(row); }'),
    },
  ],
  invalid: [
    {
      name: 'a query in a for...of',
      code: program('for (const row of rows) { await em.query(row); }'),
      errors: query,
    },
    {
      name: 'a query two methods away, in another file',
      code: program('for (const row of rows) { await ledger.record(em, row); }'),
      errors: [{ messageId: 'queryInLoop', data: { call: 'ledger.record' } }],
    },
    {
      name: 'a query per item under Promise.all',
      code: program('await Promise.all(rows.map((row) => ledger.record(em, row)));'),
      errors: query,
    },
    {
      name: 'a query per item handed over by reference',
      code: `${PRELUDE}\nconst load = (row: string) => em.query(row);\nexport const all = () => Promise.all(rows.map(load));`,
      errors: [{ messageId: 'queryInLoop', data: { call: 'load' } }],
    },
    {
      name: 'a query in a counted loop over a length',
      code: program('for (let i = 0; i < rows.length; i++) { await em.query("SELECT"); }'),
      errors: query,
    },
    {
      name: 'a query per key of an object',
      code: program('for (const key in { a: 1 }) { await em.query(key); }'),
      errors: query,
    },
    {
      name: 'a query per item of one batch, which is still per item',
      code: program('for (const row of batch) { await em.query(row); }'),
      errors: query,
    },
    {
      name: 'a query per item of each page',
      code: program('for (const page of pages) { for (const id of page) { await em.query(id); } }'),
      errors: query,
    },
    {
      name: 'a constant loop inside a loop over items',
      code: program(
        "for (const row of rows) { for (const table of ['a', 'b']) { await em.query(table + row); } }",
      ),
      errors: query,
    },
    {
      name: 'a transaction per item, reported once and not once per statement',
      code: program(
        'for (const row of rows) { await em.transaction((tx) => tx.query(row)); }',
      ),
      errors: [{ messageId: 'queryInLoop', data: { call: 'em.transaction' } }],
    },
    {
      name: 'a query inside a callback that runs in the loop',
      code: program('for (const row of rows) { await retry(() => em.query(row)); }'),
      errors: query,
    },
    {
      name: 'a query chained through reduce',
      code: program(
        'await rows.reduce((previous, row) => previous.then(() => ledger.record(em, row)), Promise.resolve());',
      ),
      errors: query,
    },
    {
      name: 'a query under a limiter, which still grows with the items',
      code: program('await Promise.all(rows.map((row) => limit(() => em.query(row))));'),
      errors: query,
    },
    {
      name: 'a query through a package typed by @types',
      code: program('for (const row of rows) { await client.query(row); }'),
      errors: query,
    },
    {
      name: 'a query in a method that also calls itself',
      code: `${PRELUDE}
        async function even(row: string): Promise<void> { await odd(row); }
        async function odd(row: string): Promise<void> { await even(row); await em.query(row); }
        export async function run() {
          for (const row of rows) { await even(row); }
          for (const row of rows) { await odd(row); }
        }`,
      errors: [...query, ...query],
    },
    {
      name: 'an external call per item',
      code: program('for (const row of rows) { await axios.get(row); }'),
      errors: external,
    },
    {
      name: 'a global fetch per item',
      code: program('await Promise.all(rows.map((row) => fetch(row)));'),
      errors: external,
    },
    {
      name: 'a package named through options',
      code: program('for (const row of rows) { await put(row); }'),
      options: [{ query: ['@acme/store'] }],
      errors: query,
    },
    {
      name: 'a whole scope named through options',
      code: program('for (const row of rows) { await put(row); }'),
      options: [{ external: ['@acme'] }],
      errors: external,
    },
  ],
});
