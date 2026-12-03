const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildTrendBuckets, getPeriodRange, parseAdminOverviewPeriod } = require('../../src/server/admin-overview');

test('admin overview trend buckets map orders, verified revenue and completed refunds per Vietnam day', () => {
  const now = new Date('2026-11-23T12:00:00.000Z');
  const range = getPeriodRange('7d', now);
  const buckets = buildTrendBuckets(
    '7d',
    range,
    [{ key: '2026-11-22', order_count: 3 }, { key: '2026-11-23', order_count: 2 }],
    [{ key: '2026-11-22', revenue_vnd: '450000' }, { key: '2026-11-23', revenue_vnd: '300000' }],
    [{ key: '2026-11-22', refunded_vnd: '150000' }],
  );

  assert.equal(buckets.length, 7);
  const nov22 = buckets.find((b) => b.key === '2026-11-22');
  const nov23 = buckets.find((b) => b.key === '2026-11-23');
  const nov17 = buckets.find((b) => b.key === '2026-11-17');
  assert.deepEqual(nov22, { key: '2026-11-22', label: '22/11', orderCount: 3, revenueVnd: 300000 });
  assert.deepEqual(nov23, { key: '2026-11-23', label: '23/11', orderCount: 2, revenueVnd: 300000 });
  assert.deepEqual(nov17, { key: '2026-11-17', label: '17/11', orderCount: 0, revenueVnd: 0 });
});

test('admin overview clamps refunded day revenue at zero and supports 12m granularity', () => {
  const now = new Date('2026-11-23T12:00:00.000Z');
  const range = getPeriodRange('12m', now);
  const buckets = buildTrendBuckets(
    '12m',
    range,
    [{ key: '2026-11', order_count: 5 }],
    [{ key: '2026-11', revenue_vnd: '100000' }],
    [{ key: '2026-11', refunded_vnd: '200000' }],
  );

  assert.equal(buckets.length, 12);
  assert.equal(buckets[buckets.length - 1].key, '2026-11');
  assert.equal(buckets[buckets.length - 1].revenueVnd, 0);
  assert.equal(parseAdminOverviewPeriod(null), '30d');
});
