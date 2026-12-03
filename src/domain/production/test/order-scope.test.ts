import { test } from 'node:test';
import { hasEarlierUnfinishedOrder } from '../planning';
import assert from 'node:assert/strict';
import { parsePlanningSince, inPlanningScope, planningCandidates, planningScopes } from '../order-scope';
import type { ProductionItem, ProductionSnapshot } from '../../../contracts/production';
const since = parsePlanningSince('2026-11-20T00:00:00+07:00');
const item = (id: string, placedAt: string, patch: Partial<ProductionItem> = {}): ProductionItem => ({ id, orderId: id, orderNumber: id, variantId: 'variant', sku: 'sku', quantity: 1, placedAt, orderStatus: 'CONFIRMED', paymentStatus: 'PAID', paymentTiming: 'PREPAID', bomRevisionId: null, groupId: null, packedAt: null, dispatchReadyAt: null, ...patch });
test('fixed Vietnam date includes the exact boundary and excludes historical orders', () => {
 assert.equal(since, '2026-11-19T17:00:00.000Z');
 assert.equal(inPlanningScope(item('a', '2026-11-19T16:59:59.999Z'), since), false);
 assert.equal(inPlanningScope(item('b', since), since), true);
 assert.equal(inPlanningScope(item('c', 'invalid'), since), false);
 for (const invalid of [undefined, '', '2026-11-20', '2026-02-30T00:00:00Z']) assert.throws(() => parsePlanningSince(invalid));
});
test('all catalogue variants use the same scope; missing BOM waits rather than disappearing', () => {
 const snapshot: ProductionSnapshot = { items: [item('old', '2026-11-18T00:00:00Z'), item('unpaid', since, { paymentStatus: 'UNPAID' }), item('packed', since, { packedAt: since }), item('later', '2026-11-21T00:00:00Z', { variantId: 'another-product' }), item('current', since)], revisions: [], inventory: [], checks: [], printers: [], supplies: [], holds: [], jobs: [] };
 assert.deepEqual(planningCandidates(snapshot, since).map(i => i.id), ['current', 'later']);
});


test('scope partitions keep complete orders and isolate missing BOM from ready orders', () => {
 const base: ProductionSnapshot={items: [item('ready-a',since,{orderId:'same',bomRevisionId:'bom'}),item('ready-b',since,{orderId:'same',bomRevisionId:'bom'}),item('waiting',since,{orderId:'other'})],revisions:[{id:'bom',kind:'BOM',status:'PUBLISHED',body:{lines:[{componentRevisionId:'part',quantity:1}]}} as ProductionSnapshot['revisions'][number]],inventory:[],checks:[],printers:[],supplies:[],holds:[],jobs:[]};
 assert.deepEqual(planningScopes(base,since,2).map(scope=>scope.map(i=>i.id)),[['ready-a','ready-b'],['waiting']]);
 assert.throws(()=>planningScopes(base,since,1),/vượt giới hạn/);
});


test('historical test orders do not block packing of recent orders under the selected scope', () => {
 const current=item('current',since,{groupId:'new-group'});
 const old=item('old','2026-11-18T00:00:00Z',{groupId:'old-group'});
 const snapshot:ProductionSnapshot={items:[old,current],revisions:[],inventory:[],checks:[],printers:[],supplies:[],holds:[],jobs:[]};
 assert.equal(hasEarlierUnfinishedOrder(snapshot,current),true);
 assert.equal(hasEarlierUnfinishedOrder(snapshot,current,since),false);
});

test('upper date bound excludes future orders while grouped QC-failed shortages remain replannable', () => {
 const now = '2026-11-23T06:00:00.000Z';
 const failedGrouped = item('reprint', '2026-11-21T00:00:00Z', { groupId: 'held-group', bomRevisionId: 'bom', quantity: 2 });
 const futureOrder = item('future', '2026-11-24T00:00:00Z', { bomRevisionId: 'bom' });
 const bom = { id: 'bom', kind: 'BOM', status: 'PUBLISHED', body: { lines: [{ componentRevisionId: 'part', quantity: 1 }] } } as ProductionSnapshot['revisions'][number];
 const snapshot: ProductionSnapshot = {
  items: [failedGrouped, futureOrder],
  revisions: [bom],
  inventory: [], checks: [], printers: [], holds: [], jobs: [],
  supplies: [{ id: 'sup-1', itemId: 'reprint', componentRevisionId: 'part', jobId: 'job-1', quantity: 2, good: 1, failed: 1, inspectedAt: now }],
 };
 assert.equal(inPlanningScope(futureOrder, since, now), false);
 assert.deepEqual(planningCandidates(snapshot, since, now).map(i => i.id), ['reprint']);
 assert.deepEqual(planningScopes(snapshot, since, 100, now).map(scope => scope.map(i => i.id)), [['reprint']]);
});
