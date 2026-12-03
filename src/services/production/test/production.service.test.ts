import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RevisionInput } from '../../../contracts/production';
import type { ProductionDependencies, ProductionWriter, ProductionPlanNotification } from '../production.ports';
import { createProductionService } from '../production.service';

const input: RevisionInput = {
  kind: 'COMPONENT',
  code: 'STAFF_COMPONENT',
  body: {
    name: 'Linh kiện thử',
    unit: 'chiếc',
    routing: 'STOCKED',
    objectsPerUnit: 1,
    mirrorRequired: false,
    technology: '',
    material: '',
    color: '',
    appearance: '',
  },
};

function serviceFor(writer: ProductionWriter) {
  const dependencies: ProductionDependencies = {
    transaction: (operation) => operation(writer),
    hash: value => JSON.stringify(value),
    now: () => new Date(0).toISOString(),
  };
  return createProductionService(dependencies);
}

test('only ADMIN can save production metadata, publish revisions, or change printer configuration', async () => {
  let savedBy = '';
  const writer = {
    replay: async () => null,
    remember: async () => undefined,
    saveRevision: async (_input: RevisionInput, actorId: string) => {
      savedBy = actorId;
      return 'revision-id';
    },
    audit: async () => undefined,
  } as unknown as ProductionWriter;
  const service = serviceFor(writer);

  assert.deepEqual(
    await service.saveRevision({ id: 'admin-id', role: 'ADMIN' }, 'admin-request-key', input),
    { id: 'revision-id' },
  );
  assert.equal(savedBy, 'admin-id');
  for (const role of ['WORKSHOP_OPERATOR', 'AGENT'] as const) {
    assert.throws(
      () => service.saveRevision({ id: `${role}-id`, role }, `${role}-request-key`, input),
      /Vai trò hiện tại không có quyền/,
    );
  }
  assert.throws(
    () => service.revisionAction({ id: 'operator-id', role: 'WORKSHOP_OPERATOR' }, 'publish-request-key', 'revision-id', 'PUBLISH'),
    /Vai trò hiện tại không có quyền/,
  );
  assert.throws(
    () => service.savePrinter({ id: 'operator-id', role: 'WORKSHOP_OPERATOR' }, 'printer-request-key', { code: 'P1', name: 'Máy', technology: 'FDM', status: 'AVAILABLE' }),
    /Vai trò hiện tại không có quyền/,
  );
});

test('proposing a plan is ADMIN/AGENT only, queues its alert once and replay does not notify twice', async () => {
  const calls: string[] = [];
  const alerts: ProductionPlanNotification[] = [];
  let remembered = false;
  const writer = {
    async replay() { return remembered ? { actorId: 'admin-id', requestHash: 'hash', result: { id: 'plan-id' } } : null; },
    async remember() { calls.push('remember'); remembered = true; },
    async pinRequirements() {},
    async snapshot() { return { revisions: [], items: [], inventory: [], checks: [], printers: [], supplies: [], holds: [], jobs: [] }; },
    async savePlan() { calls.push('save'); return 'plan-id'; },
    async audit() { calls.push('audit'); },
  } as unknown as ProductionWriter;
  const service = createProductionService({
    hash: () => 'hash', now: () => new Date(0).toISOString(),
    transaction: run => run(writer, { async planProposed(input) { calls.push('notify'); alerts.push(input); } }),
  });
  assert.throws(
    () => service.propose({ id: 'operator-id', role: 'WORKSHOP_OPERATOR' }, 'op-propose', ['missing-item'], [], new Date(0).toISOString()),
    /Vai trò hiện tại không có quyền/,
  );
  const propose = () => service.propose({ id: 'admin-id', role: 'ADMIN' }, 'request-key', ['missing-item'], [], new Date(0).toISOString());
  assert.deepEqual(await propose(), { id: 'plan-id' });
  assert.deepEqual(await propose(), { id: 'plan-id' });
  assert.deepEqual(calls, ['save', 'audit', 'notify', 'remember']);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].status, 'WAITING_DATA');
  assert.equal(alerts[0].blockerCount, 1);
});

function deletionFixture(status = 'PENDING_APPROVAL') {
  const calls: string[] = [];
  let deleted = false;
  const receipts = new Map<string, { actorId: string; requestHash: string; result: unknown }>();
  const writer = {
    async replay(key: string) { return receipts.get(key) ?? null; },
    async remember(_key: string, actorId: string, requestHash: string, result: unknown) { receipts.set(_key, { actorId, requestHash, result }); },
    async plan() { return deleted ? null : { id: 'plan-id', revision: 2, status }; },
    async deletePlan() { calls.push('delete'); deleted = true; },
    async audit(action: string) { calls.push(action); },
  } as unknown as ProductionWriter;
  return { service: serviceFor(writer), calls };
}

test('only admin can delete plans; revision, state and existence are checked before writing', async () => {
  for (const role of ['WORKSHOP_OPERATOR', 'AGENT'] as const) {
    const f = deletionFixture();
    assert.throws(() => f.service.deletePlan({ id: 'actor', role }, 'key', 'plan-id', 2), /quyền/);
    assert.deepEqual(f.calls, []);
  }
  for (const status of ['APPROVED', 'UNKNOWN']) {
    const f = deletionFixture(status);
    await assert.rejects(f.service.deletePlan({ id: 'admin', role: 'ADMIN' }, 'key', 'plan-id', 2), /chưa được duyệt/);
    assert.deepEqual(f.calls, []);
  }
  const stale = deletionFixture();
  await assert.rejects(stale.service.deletePlan({ id: 'admin', role: 'ADMIN' }, 'key', 'plan-id', 1), /phiên bản mới/);
  assert.deepEqual(stale.calls, []);
});

test('deletion audits once, replays safely and a new request cannot access a deleted plan', async () => {
  for (const status of ['WAITING_DATA', 'PENDING_APPROVAL', 'STALE', 'REJECTED', 'SUPERSEDED']) {
    const f = deletionFixture(status);
    const actor = { id: 'admin', role: 'ADMIN' as const };
    await f.service.deletePlan(actor, 'key', 'plan-id', 2);
    await f.service.deletePlan(actor, 'key', 'plan-id', 2);
    assert.deepEqual(f.calls, ['delete', 'PLAN_DELETED']);
    await assert.rejects(f.service.deletePlan(actor, 'new-key', 'plan-id', 2), /Không tìm thấy/);
    // A replay key is bound to both the actor and requested revision.
    await assert.rejects(f.service.deletePlan(actor, 'key', 'plan-id', 3), /Khóa thao tác/);
  }
});


test('the configured order boundary blocks historical IDs before preparing requirements', async () => {
 let pinned = false;
 const writer = { replay: async () => null, snapshot: async () => ({ items: [{ id: 'old', placedAt: '2026-11-19T16:59:59Z', orderStatus: 'CONFIRMED', paymentStatus: 'PAID' }] }), pinRequirements: async () => { pinned = true; } } as unknown as ProductionWriter;
 const service = createProductionService({ transaction: operation => operation(writer), hash: JSON.stringify, now: () => '2026-11-22T00:00:00Z', planningSince: () => '2026-11-19T17:00:00Z' });
 await assert.rejects(service.prepare({ id: 'admin', role: 'ADMIN' }, 'scope-regression-key', ['old']), /ngoài thời gian/);
 assert.equal(pinned, false);
});


test('old pending plans without resource intervals cannot bypass the new scheduling policy', async () => {
 let applied=false;
 const snapshot={items:[],jobs:[]};
 const writer={replay:async()=>null,plan:async()=>({id:'old-plan',revision:1,status:'PENDING_APPROVAL',snapshotHash:JSON.stringify(snapshot),body:{itemIds:[],blockers:[],jobs:[{startAt:'2026-11-23T00:00:00Z'}]}}),snapshot:async()=>snapshot,applyPlan:async()=>{applied=true;}} as unknown as ProductionWriter;
 const service=serviceFor(writer);
 await assert.rejects(service.decide({id:'admin',role:'ADMIN'},'old-plan-key', 'old-plan',1,'APPROVE','reviewed'),/chưa có lịch nguồn lực/);
 assert.equal(applied,false);
});

test('AGENT and WORKSHOP_OPERATOR cannot approve or reject production plans', () => {
 const calls: string[] = [];
 const writer = {
  replay: async () => null,
  plan: async () => { calls.push('read-plan'); return null; },
  audit: async () => { calls.push('audit'); },
 } as unknown as ProductionWriter;
 const service = serviceFor(writer);
 for (const role of ['AGENT', 'WORKSHOP_OPERATOR'] as const) {
  for (const decision of ['APPROVE','REJECT'] as const) assert.throws(() => service.decide({ id: `${role}-id`, role }, 'decision-key', 'plan-id', 1, decision, 'Quyết định'), /quyền/);
 }
 assert.deepEqual(calls, []);
});

test('per-step assignment isolation: assigned operator runs print, assigned QC inspects, unassigned gets uniform 403, ADMIN takeover audits ownerTakeover', async () => {
  const audits: Array<{ action: string; detail: Record<string, unknown> }> = [];
  const job = {
    id: 'job-1',
    printerId: 'p1',
    holdId: 'h1',
    status: 'QUEUED',
    assignedOperatorId: 'an-id',
    assignedQcId: 'binh-id',
    assignmentVersion: 1,
    check: {
      id: 'c1',
      code: 'CHK-1',
      profileRevisionId: 'prof-1',
      members: [{ componentRevisionId: 'comp-1', quantity: 1 }],
      durationMinutes: 60,
      preparationMinutes: 5,
      finishingMinutes: 5,
      materialQuantity: 10,
      resourcesConfirmed: true,
      evidenceCode: 'EV-1',
      verifiedBy: 'admin-id',
      revoked: false,
    },
    supplies: [{ id: 'sup-1', itemId: 'item-1', componentRevisionId: 'comp-1', quantity: 1 }],
  };
  const writer = {
    replay: async () => null,
    remember: async () => undefined,
    snapshot: async () => ({
      revisions: [
        { id: 'comp-1', kind: 'COMPONENT', code: 'C1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: null, verifiedBy: 'admin-id', verifiedAt: '2026-11-30T00:00:00Z', body: { name: 'Thân', unit: 'cụm', routing: 'PRINTED', objectsPerUnit: 1, mirrorRequired: false, technology: 'FDM', material: 'PLA', color: 'Đen', appearance: 'Mờ' } },
        { id: 'prof-1', kind: 'PROFILE', code: 'P1', revision: 1, status: 'PUBLISHED', variantId: null, printerId: 'p1', verifiedBy: 'admin-id', verifiedAt: '2026-11-30T00:00:00Z', body: { name: 'PLA Đen', technology: 'FDM', material: 'PLA', color: 'Đen', appearance: 'Mờ', processCode: 'FDM-02' } },
      ],
      items: [{ id: 'item-1', orderStatus: 'CONFIRMED', paymentStatus: 'PAID', paymentTiming: 'PREPAID' }],
      inventory: [],
      checks: [job.check],
      printers: [{ id: 'p1', code: 'A1', name: 'Bambu A1', technology: 'FDM', status: 'AVAILABLE' }],
      supplies: [],
      holds: [{ id: 'h1', printerId: 'p1', releasedAt: null }],
      jobs: [{ ...job }],
    }),
    isActiveWorkshopOperator: async (id: string) => id === 'an-id' || id === 'binh-id',
    assignJob: async (_id: string, step: 'PRINT' | 'QC', assigneeId: string | null) => {
      if (step === 'PRINT') job.assignedOperatorId = assigneeId as string;
      else job.assignedQcId = assigneeId as string;
      job.assignmentVersion += 1;
      return job.assignmentVersion;
    },
    jobAction: async (_id: string, action: string) => {
      if (action === 'START') job.status = 'PRINTING';
      if (action === 'FINISH') job.status = 'POST_PROCESSING';
      if (action === 'QC_READY') job.status = 'QC_PENDING';
    },
    inspect: async () => { job.status = 'COMPLETED'; },
    event: async () => undefined,
    audit: async (action: string, _id: string, _actor: string, detail: Record<string, unknown>) => {
      audits.push({ action, detail });
    },
  } as unknown as ProductionWriter;
  const service = serviceFor(writer);

  // Stale assignment version returns 409; non-ADMIN cannot assign.
  assert.throws(() => service.assignJob({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, 'k0', 'job-1', 'QC', 'binh-id', 1, ''), /quyền/);
  await assert.rejects(service.assignJob({ id: 'admin-id', role: 'ADMIN' }, 'k1', 'job-1', 'QC', 'binh-id', 99, ''), { status: 409 });

  // Changing QC does not clear print assignee.
  const reassigned = await service.assignJob({ id: 'admin-id', role: 'ADMIN' }, 'k2', 'job-1', 'QC', 'binh-id', 1, 'Giao Bình QC') as { assignmentVersion: number };
  assert.equal(reassigned.assignmentVersion, 2);
  assert.equal(job.assignedOperatorId, 'an-id');

  // Unassigned / wrong-step operator gets uniform 403 (even for unknown ID, no existence oracle).
  await assert.rejects(service.jobAction({ id: 'binh-id', role: 'WORKSHOP_OPERATOR' }, 'k3', 'job-1', 'START'), { status: 403 });
  await assert.rejects(service.jobAction({ id: 'cuong-id', role: 'WORKSHOP_OPERATOR' }, 'k4', 'unknown-job', 'START'), { status: 403 });

  // Assigned operator An starts job; ADMIN intervenes directly on FINISH with ownerTakeover: true.
  await service.jobAction({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, 'k5', 'job-1', 'START');
  assert.equal(job.status, 'PRINTING');
  await service.jobAction({ id: 'admin-id', role: 'ADMIN' }, 'k6', 'job-1', 'FINISH');
  assert.equal(job.status, 'POST_PROCESSING');
  assert.equal(audits.at(-1)?.detail.ownerTakeover, true);
  assert.equal(audits.at(-1)?.detail.assignedUserId, 'an-id');

  await service.jobAction({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, 'k7', 'job-1', 'QC_READY');
  // An cannot QC; Bình can QC.
  await assert.rejects(service.inspect({ id: 'an-id', role: 'WORKSHOP_OPERATOR' }, 'k8', 'job-1', [{ supplyId: 'sup-1', good: 1, failed: 0 }]), { status: 403 });
  await service.inspect({ id: 'binh-id', role: 'WORKSHOP_OPERATOR' }, 'k9', 'job-1', [{ supplyId: 'sup-1', good: 1, failed: 0 }]);
  assert.equal(job.status, 'COMPLETED');
});
