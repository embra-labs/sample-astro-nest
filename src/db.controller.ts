import { Controller, Get } from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { PrismaService } from './prisma.service';

// The app role cannot read Embra's migration ledger, so check the objects each migration file creates instead.

type ObjectKind = 'table' | 'column' | 'index' | 'constraint';
type SchemaObject = { kind: ObjectKind; name: string; table?: string; present: boolean };
type MigrationFile = { name: string; sha256: string; statements: number; objects: SchemaObject[]; status: 'applied' | 'missing' | 'unknown' };

const STARTED_AT = new Date().toISOString();

function migrationsDir(): string | undefined {
  // dist/db.controller.js -> repo root; cwd is the repo root under Railpack and in local runs.
  for (const dir of [join(__dirname, '..', 'migrations'), join(process.cwd(), 'migrations')]) {
    if (existsSync(dir)) return dir;
  }
  return undefined;
}

const ident = String.raw`"?([A-Za-z_][A-Za-z0-9_]*)"?`;
const patterns: { kind: ObjectKind; re: RegExp }[] = [
  { kind: 'table', re: new RegExp(String.raw`CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\.)?${ident}`, 'gi') },
  { kind: 'index', re: new RegExp(String.raw`CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?${ident}`, 'gi') },
  { kind: 'column', re: new RegExp(String.raw`ALTER\s+TABLE\s+(?:ONLY\s+)?(?:"?public"?\.)?${ident}\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?${ident}`, 'gi') },
  { kind: 'constraint', re: new RegExp(String.raw`ALTER\s+TABLE\s+(?:ONLY\s+)?(?:"?public"?\.)?${ident}\s+ADD\s+CONSTRAINT\s+${ident}`, 'gi') },
];

function parseObjects(sql: string): Omit<SchemaObject, 'present'>[] {
  const body = sql.replace(/--[^\n]*/g, '');
  const out: Omit<SchemaObject, 'present'>[] = [];
  for (const { kind, re } of patterns) {
    for (const m of body.matchAll(re)) {
      if (kind === 'column' || kind === 'constraint') out.push({ kind, table: m[1], name: m[2] });
      else out.push({ kind, name: m[1] });
    }
  }
  return out;
}

@Controller('db')
export class DbController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async overview() {
    const [pg] = await this.db.$queryRaw<{ version: string; database: string; role: string; size: string; now: Date }[]>`
      SELECT current_setting('server_version') AS version, current_database() AS database, current_user AS role,
             pg_database_size(current_database())::text AS size, now() AS now`;

    const tables = await this.db.$queryRaw<{ name: string; size: string; columns: number }[]>`
      SELECT c.relname AS name, pg_total_relation_size(c.oid)::text AS size,
             (SELECT count(*)::int FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columns
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY c.relname`;
    // Exact counts: the sample tables are small.
    const rows: Record<string, number> = {};
    for (const t of tables) {
      const [r] = await this.db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM public."${t.name.replace(/"/g, '""')}"`);
      rows[t.name] = r.n;
    }

    const cols = await this.db.$queryRaw<{ table: string; column: string }[]>`
      SELECT table_name AS "table", column_name AS "column" FROM information_schema.columns WHERE table_schema = 'public'`;
    const idx = await this.db.$queryRaw<{ name: string }[]>`SELECT indexname AS name FROM pg_indexes WHERE schemaname = 'public'`;
    const cons = await this.db.$queryRaw<{ table: string; name: string }[]>`
      SELECT cl.relname AS "table", co.conname AS name FROM pg_constraint co
      JOIN pg_class cl ON cl.oid = co.conrelid JOIN pg_namespace n ON n.oid = cl.relnamespace WHERE n.nspname = 'public'`;
    const tableSet = new Set(tables.map((t) => t.name));
    const colSet = new Set(cols.map((c) => `${c.table}.${c.column}`));
    const idxSet = new Set(idx.map((i) => i.name));
    const conSet = new Set(cons.map((c) => `${c.table}.${c.name}`));
    const present = (o: Omit<SchemaObject, 'present'>) =>
      o.kind === 'table' ? tableSet.has(o.name)
        : o.kind === 'index' ? idxSet.has(o.name)
          : o.kind === 'column' ? colSet.has(`${o.table}.${o.name}`)
            : conSet.has(`${o.table}.${o.name}`);

    const dir = migrationsDir();
    const migrations: MigrationFile[] = (dir ? readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : []).map((name) => {
      const sql = readFileSync(join(dir!, name), 'utf8');
      const objects = parseObjects(sql).map((o) => ({ ...o, present: present(o) }));
      const statements = sql.replace(/--[^\n]*/g, '').split(';').filter((s) => s.trim()).length;
      const status = objects.length === 0 ? 'unknown' : objects.every((o) => o.present) ? 'applied' : 'missing';
      return { name, sha256: createHash('sha256').update(sql).digest('hex'), statements, objects, status };
    });

    return {
      // false: no migrations/ in the image, so 0/0 is not "in sync".
      migrationsFound: dir !== undefined,
      release: {
        gitSha: process.env.EMBRA_GIT_SHA ?? null,
        startedAt: STARTED_AT,
        node: process.version,
        fork: process.env.EMBRA_FORK === '1',
      },
      postgres: { ...pg, size: Number(pg.size) },
      tables: tables.map((t) => ({ name: t.name, columns: t.columns, rows: rows[t.name], size: Number(t.size) })),
      migrations,
    };
  }
}
