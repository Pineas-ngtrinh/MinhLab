import test, { type TestContext } from 'node:test';
import { EmailService } from '../../integrations/notifications/payment-email';
import { SITE_CONFIG } from '../../config/site.config';
import type { PoolClient } from 'pg';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { deliverQueuedMail } from '../../integrations/notifications/mail-delivery';

function credentials(t: TestContext) {
    const before = { key: process.env.RESEND_API_KEY, from: process.env.EMAIL_FROM };
    process.env.RESEND_API_KEY = 'fixture-only'; process.env.EMAIL_FROM = 'shop@example.test';
    t.after(() => {
        if (before.key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = before.key;
        if (before.from === undefined) delete process.env.EMAIL_FROM; else process.env.EMAIL_FROM = before.from;
    });
}

function mailbox(usable = true) {
    const writes: { sql: string; values?: unknown[] }[] = [];
    const client = {
        async query(sql: string, values?: unknown[]) {
            writes.push({ sql, values });
            return { rows: sql.startsWith('SELECT') ? [{ id: 'mail-1', recipient: 'customer@example.test', subject: 'Test', body_text: 'Test message', usable }] : [] };
        },
        release() {},
    };
    return { pool: { connect: async () => client } as unknown as Pool, writes };
}

test('delivery retries reuse the provider idempotency key and require a message acknowledgement', async t => {
    credentials(t);
    const box = mailbox();
    const keys: string[] = [];
    let attempt = 0;
    t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
        keys.push((options.headers as Record<string, string>)['Idempotency-Key']);
        attempt++;
        return new Response(JSON.stringify(attempt === 1 ? {} : { id: 'provider-1' }), { status: 200 });
    });
    assert.equal(await deliverQueuedMail(box.pool), 'failed');
    assert.equal(await deliverQueuedMail(box.pool), 'sent');
    assert.deepEqual(keys, ['minhlab-mail-1', 'minhlab-mail-1']);
    assert(box.writes.some(w => w.sql.includes("retry_after=now()+interval '5 minutes'")));
    const sent = box.writes.find(w => w.sql.includes("status='SENT'"));
    assert.deepEqual(sent?.values, ['mail-1', 'provider-1']);
});

test('provider errors keep mail for retry; expired account tokens never contact the provider', async t => {
    credentials(t);
    let sends = 0;
    t.mock.method(globalThis, 'fetch', async () => { sends++; return new Response('{}', { status: 503 }); });
    const failed = mailbox();
    assert.equal(await deliverQueuedMail(failed.pool), 'failed');
    assert(!failed.writes.some(w => w.sql.includes("status='SENT'")));
    const expired = mailbox(false);
    assert.equal(await deliverQueuedMail(expired.pool), 'discarded');
    assert.equal(sends, 1);
    assert(expired.writes.some(w => w.sql.includes('ACCOUNT_TOKEN_UNUSABLE')));
});

 test('store payment declaration mail targets the configured contact and only queues', async () => {
    let recipient: unknown;
    const client = { query: async (_sql: string, values: unknown[]) => { recipient = values[2]; return { rowCount: 1 }; } } as unknown as PoolClient;
    await EmailService.sendPaymentDeclaredToStore({ orderNumber: 'FIXTURE', amount: 1000, adminVerifyUrl: 'https://example.test/admin' }, client);
    assert.equal(recipient, SITE_CONFIG.contact.email);
 });
