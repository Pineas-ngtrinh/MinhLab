const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { gzipSync } = require('node:zlib');
const { Pool } = require('pg');
const root = process.cwd();
const { resolveProductionTestTarget } = require(path.join(root, 'scripts/lib/production-test-target.cjs'));
const { sourceUrl } = resolveProductionTestTarget(process.env);
const databases = ['minhlab_submission_source', 'minhlab_submission_restore'];
const pools = [];
const quote = value => '"' + value.replaceAll('"', '""') + '"';
const urlFor = name => { const url = new URL(sourceUrl); url.pathname = '/' + name; return url.href; };
const control = new Pool({ connectionString: urlFor('postgres') });

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr || result.error?.message || result.stdout);
  return result.stdout;
}

function script(filename, database) {
  return run(process.execPath, [filename], {
    ...process.env, MINHLAB_ENV_FROM_PROCESS: 'true',
    MIGRATION_DATABASE_URL: urlFor(database), DATABASE_URL: urlFor(database),
  });
}

function normalizeDump(sql) {
  return sql.split('\n').filter(line => !/^\\(?:un)?restrict\s/.test(line)
    && !/^SET transaction_timeout =/.test(line)
    && !/^-- Dumped (?:from|by) database version/.test(line)).join('\n').trim();
}

function dump(database, schemaOnly = false) {
  return normalizeDump(run('pg_dump', ['--dbname=' + urlFor(database), '--no-owner', '--no-privileges',
    '--no-comments', '--no-tablespaces', '--no-security-labels', '--encoding=UTF8',
    ...(schemaOnly ? ['--schema-only'] : ['--column-inserts'])]));
}

function canonicalSchema(sql) {
  // PostgreSQL rewrites varchar-array casts to per-literal text casts after restore.
  return sql.replace(/\(ARRAY\[((?:'(?:[^']|'')*'::character varying)(?:,\s*'(?:[^']|'')*'::character varying)*)\]\)::text\[\]/g,
    (_, items) => 'ARRAY[' + items.replace(/('(?:[^']|'')*'::character varying)/g, '($1)::text') + ']');
}

async function inventory(pool) {
  const tables = (await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(row => row.tablename);
  const data = {};
  for (const name of tables) {
    data[name] = (await pool.query(`SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb) AS rows FROM public.${quote(name)} t`)).rows[0].rows;
  }
  return data;
}

async function sequences(pool) {
  const result = {};
  for (const row of (await pool.query("SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename")).rows) {
    result[row.sequencename] = (await pool.query(`SELECT last_value::text,is_called FROM public.${quote(row.sequencename)}`)).rows[0];
  }
  return result;
}

async function main() {
  try {
    assert.equal(process.env.GITHUB_ACTIONS, 'true');
    assert.equal(process.env.MINHLAB_EXTERNAL_TEST_DATABASE_LIFECYCLE, 'true');
    assert.match((await control.query("SELECT current_setting('data_directory') AS directory")).rows[0].directory, /^\/var\/lib\/postgresql\/data\/?$/);
    for (const name of databases) await control.query(`CREATE DATABASE ${quote(name)}`);
    const source = new Pool({ connectionString: urlFor(databases[0]) }); pools.push(source);
    const restored = new Pool({ connectionString: urlFor(databases[1]) }); pools.push(restored);
    script('scripts/database/db-migrate.cjs', databases[0]);
    assert.equal(script('scripts/database/db-migrate.cjs', databases[0]).trim(), '');
    script('scripts/database/db-seed-catalog.cjs', databases[0]);
    require(path.join(root, 'scripts/lib/register-typescript.cjs'));
    const { ROLES } = require(path.join(root, 'src/lib/auth-roles.ts'));
    const { PostgresAuthRepository } = require(path.join(root, 'src/repositories/auth/auth.repository.ts'));
    const accounts = new PostgresAuthRepository(source);
    for (const role of Object.values(ROLES)) await accounts.ensureRole(role);
    const migrationFiles = fs.readdirSync(path.join(root, 'database/migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort();
    assert.equal(migrationFiles.length, 44);
    const applied = (await source.query('SELECT filename,checksum FROM schema_migrations ORDER BY filename')).rows;
    assert.deepEqual(applied, migrationFiles.map(filename => ({ filename,
      checksum: createHash('sha256').update(fs.readFileSync(path.join(root, 'database/migrations', filename))).digest('hex'),
    })));
    const before = await inventory(source);
    const allowed = new Set(['categories','materials','products','product_variants','product_images','roles','schema_migrations','shipping_promotion']);
    for (const [table, rows] of Object.entries(before)) if (!allowed.has(table)) assert.equal(rows.length, 0, table);
    const seed = require(path.join(root, 'database/seeds/catalog.json'));
    assert.equal(before.products.length, seed.products.length);
    assert.equal(before.categories.length, seed.categories.length);
    assert.equal(before.product_variants.length, seed.products.reduce((sum, item) => sum + (item.colors?.length || 1), 0));
    assert.deepEqual(before.roles.filter(role => role.is_active).map(role => role.code).sort(), Object.keys(ROLES).sort());
    assert(before.products.every(product => product.publication_status === 'DRAFT' && product.compliance_status === 'NEEDS_REVIEW'));
    const sql = `-- MinhLab 3D: schema va du lieu mau PostgreSQL.\n-- Dung cho database trong; khong chua tai khoan, don hang hoac du lieu khach.\n-- Nguon: migrations 001-044, commit 2448418d888e8eaa657ae72a604452b25ee77079.\nBEGIN;\nDO $minhlab_empty_database$\nBEGIN\n  IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f')) THEN\n    RAISE EXCEPTION 'Chi import MinhLab vao database trong. Khong ghi de database dang su dung.';\n  END IF;\nEND;\n$minhlab_empty_database$;\n\n${dump(databases[0])}\n\nCOMMIT;\n`;
    assert(!/^\\/m.test(sql), 'The export must be plain SQL without psql meta commands');
    const filename = path.join(root, 'database/minhlab.sql');
    fs.writeFileSync(filename, sql);
    run('psql', ['-X', '--dbname=' + urlFor(databases[1]), '--set=ON_ERROR_STOP=1', '--file=' + filename]);
    const sourceSchema = canonicalSchema(dump(databases[0], true));
    const restoredSchema = canonicalSchema(dump(databases[1], true));
    if (sourceSchema !== restoredSchema) {
      fs.writeFileSync('/tmp/minhlab-schema-source.sql', sourceSchema);
      fs.writeFileSync('/tmp/minhlab-schema-restored.sql', restoredSchema);
      console.log(spawnSync('diff', ['-u', '/tmp/minhlab-schema-source.sql', '/tmp/minhlab-schema-restored.sql'], { encoding: 'utf8' }).stdout);
    }
    assert.equal(createHash('sha256').update(sourceSchema).digest('hex'), createHash('sha256').update(restoredSchema).digest('hex'), 'Restored schema must match migrations');
    assert.deepEqual(await inventory(restored), before, 'All restored rows must match');
    assert.deepEqual(await sequences(restored), await sequences(source), 'Sequences must retain their values');
    const rejected = spawnSync('psql', ['-X', '--dbname=' + urlFor(databases[1]), '--set=ON_ERROR_STOP=1', '--file=' + filename], { encoding: 'utf8' });
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /Chi import MinhLab vao database trong/);
    assert.deepEqual(await inventory(restored), before, 'Rejected re-import must not change data');
    assert.equal(script('scripts/database/db-migrate.cjs', databases[1]).trim(), '');
    assert.equal(script('scripts/database/db-migrate.cjs', databases[1]).trim(), '');
    script('scripts/database/db-seed-catalog.cjs', databases[1]);
    assert.deepEqual(await inventory(restored), before, 'Seed replay must not duplicate or alter rows');
    script('scripts/database/db-grant-runtime.cjs', databases[1]);
    const rights = (await restored.query("SELECT r.rolsuper,has_table_privilege('minhlab_app','orders','DELETE') AS can_delete,has_column_privilege('minhlab_app','attachments','is_current','UPDATE') AS can_update_current FROM pg_roles r WHERE r.rolname='minhlab_app'")).rows[0];
    assert.deepEqual(rights, { rolsuper: false, can_delete: false, can_update_current: true });
    const summary = { migrations: applied.length, tables: Object.keys(before).length, products: before.products.length,
      categories: before.categories.length, variants: before.product_variants.length, materials: before.materials.length,
      roles: before.roles.length, users: before.users.length, orders: before.orders.length,
      schemaMatches: true, rowsMatch: true, sequencesMatch: true, emptyDatabaseGuard: true,
      migrationReplay: true, seedReplay: true, runtimePrivileges: true,
      sqlBytes: Buffer.byteLength(sql), sqlSha256: createHash('sha256').update(sql).digest('hex') };
    console.log('DB_SUBMISSION_SUMMARY=' + JSON.stringify(summary));
    const compressed = gzipSync(Buffer.from(sql), { level: 9 }).toString('base64');
    for (let start=0,index=0; start<compressed.length; start+=8000,index++) console.log(`DB_SUBMISSION_SQL_${index}=` + compressed.slice(start,start+8000));
    console.log('DB_SUBMISSION_SQL_COMPLETE');
  } finally {
    for (const pool of pools) await pool.end();
    // GitHub removes the whole disposable service after the job, once pools have drained.
    await control.end();
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
