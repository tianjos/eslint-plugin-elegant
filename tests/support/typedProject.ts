import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const FILES = {
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'CommonJS',
      moduleResolution: 'Node10',
      ignoreDeprecations: '6.0',
      lib: ['ES2022', 'DOM'],
      types: [],
      strict: true,
    },
    include: ['*.ts'],
  }),
  'file.ts': '',
  'ledger.ts': `
    import { EntityManager } from 'typeorm';
    export class Ledger {
      async record(em: EntityManager, row: string): Promise<void> {
        await this.insert(em, row);
      }
      async recordMany(em: EntityManager, rows: string[]): Promise<void> {
        await em.query('INSERT', rows);
      }
      format(row: string): string {
        return row.trim();
      }
      private async insert(em: EntityManager, row: string): Promise<void> {
        await em.query('INSERT', [row]);
      }
    }
    export abstract class Port {
      abstract send(row: string): Promise<void>;
    }
  `,
  'node_modules/typeorm/index.d.ts': `
    export declare class EntityManager {
      query(sql: string, parameters?: unknown[]): Promise<unknown>;
      create(row: string): string;
      transaction<T>(run: (em: EntityManager) => Promise<T>): Promise<T>;
    }
  `,
  'node_modules/@types/pg/index.d.ts': `
    export declare class Client {
      query(sql: string): Promise<unknown>;
    }
  `,
  'node_modules/axios/index.d.ts': `
    declare const axios: { get(url: string): Promise<unknown> };
    export default axios;
  `,
  'node_modules/p-limit/index.d.ts': `
    export default function pLimit(
      concurrency: number,
    ): <T>(run: () => Promise<T>) => Promise<T>;
  `,
  'node_modules/@acme/store/index.d.ts': `
    export declare const put: (row: string) => Promise<void>;
  `,
};

/**
 * A throwaway TypeScript project on disk, for rules that read types. The
 * packages in it are declarations only: a rule sees where a call is declared,
 * never what it runs, so the real libraries would add nothing but weight.
 */
export const typedProject = (): string => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'elegant-typed-')));

  for (const [name, content] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }

  return root;
};
