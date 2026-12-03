import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pool } from 'pg';
import { catalogAdminRepository } from '../catalog-write.repository';
import { AppError } from '../../../lib/errors';

test('category deletion reports conflicts for both PostgreSQL reference errors', async () => {
  const originalPool = globalThis.minhlabPgPool;
  let databaseError: { code: string; constraint: string };
  globalThis.minhlabPgPool = {
    async query() { throw databaseError; },
  } as unknown as Pool;

  try {
    for (const code of ['23001', '23503']) {
      for (const constraint of ['products_category_id_fkey', 'categories_parent_id_fkey']) {
        databaseError = { code, constraint };
        await assert.rejects(catalogAdminRepository.deleteCategory('category', 'admin'),
          (error: unknown) => error instanceof AppError && error.status === 409);
      }
    }

    databaseError = { code: '23503', constraint: 'audit_logs_actor_user_id_fkey' };
    await assert.rejects(catalogAdminRepository.deleteCategory('category', 'admin'),
      (error: unknown) => error === databaseError);
  } finally {
    globalThis.minhlabPgPool = originalPool;
  }
});
