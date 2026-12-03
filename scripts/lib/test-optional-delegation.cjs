// Kiểm thử tích hợp PostgreSQL + HTTP cho mô hình giao việc tùy chọn & không gian "Việc của tôi" (MINHLAB-OPTIONAL-DELEGATION).
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function testOptionalDelegation({
  check,
  call,
  paymentReview,
  pool,
  owner,
  other,
  admin,
  orderInput,
  product,
  account,
}) {
  const command = (body, actor = admin, key = randomUUID()) =>
    call('production', 'POST', body, actor.cookie, undefined, undefined, { 'Idempotency-Key': key });
  const ok = async (body, actor = admin, key) => {
    const r = await command(body, actor, key);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.data;
  };
  const workspace = async (actor = admin) => {
    const r = await call('production', 'GET', undefined, actor.cookie);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.data;
  };

  // Chuẩn bị máy in, vật liệu, linh kiện, cấu hình và BOM riêng để kịch bản độc lập với các test trước.
  const spec = {
    name: 'Delegation fixture body',
    unit: 'cụm',
    envelope: { width: 10, depth: 10, height: 10 },
    routing: 'PRINTED',
    objectsPerUnit: 1,
    mirrorRequired: false,
    technology: 'FDM',
    material: 'DELEG_PLA',
    color: 'DELEG_WHITE',
    appearance: 'MATTE',
  };
  const pub = async (input) => {
    const { id } = await ok({ action: 'SAVE_REVISION', input }, admin);
    await ok({ action: 'VERIFY', id }, admin);
    await ok({ action: 'PUBLISH', id }, admin);
    return id;
  };
  const setInv = async (stockKey, quantity) => {
    const s = await workspace(admin);
    const rev = s.inventory.find(i => i.key === stockKey)?.revision ?? 0;
    await ok({ action: 'INVENTORY', stockKey, quantity, revision: rev }, admin);
  };

  const compId = await pub({ kind: 'COMPONENT', code: 'DELEG_COMP', body: spec });
  const printerId = (await ok({
    action: 'SAVE_PRINTER',
    input: { code: 'DELEG_PRINTER', name: 'Bambu Delegator', technology: 'FDM', status: 'AVAILABLE' },
  }, admin)).id;
  const profileId = await pub({
    kind: 'PROFILE',
    code: 'DELEG_PROFILE',
    printerId,
    body: {
      name: 'Deleg PLA White',
      technology: 'FDM',
      material: spec.material,
      color: spec.color,
      appearance: spec.appearance,
      processCode: 'DELEG_02',
      plate: { width: 180, depth: 180, height: 180, margin: 2, spacing: 2 },
    },
  });
  const variantId = (await pool.query(
    `INSERT INTO product_variants(product_id,sku,variant_name,color_name,sale_price,status)
     SELECT id,'DELEG-SKU-1','Delegation White','Trắng',150000,'ACTIVE' FROM products WHERE slug=$1 RETURNING id`,
    [product.slug],
  )).rows[0].id;
  const bomId = await pub({
    kind: 'BOM',
    code: 'DELEG_BOM',
    variantId,
    body: { lines: [{ componentRevisionId: compId, quantity: 1 }] },
  });
  const check1Id = (await ok({
    action: 'SAVE_CHECK',
    input: {
      code: 'DELEG_CHK_1',
      profileRevisionId: profileId,
      members: [{ componentRevisionId: compId, quantity: 1 }],
      durationMinutes: 1,
      preparationMinutes: 0,
      finishingMinutes: 1,
      materialQuantity: 1,
      evidenceCode: 'DELEG_EV_1',
      resourcesConfirmed: true,
    },
  }, admin)).id;
  const check2Id = (await ok({
    action: 'SAVE_CHECK',
    input: {
      code: 'DELEG_CHK_2',
      profileRevisionId: profileId,
      members: [{ componentRevisionId: compId, quantity: 2 }],
      durationMinutes: 1,
      preparationMinutes: 0,
      finishingMinutes: 1,
      materialQuantity: 2,
      evidenceCode: 'DELEG_EV_2',
      resourcesConfirmed: true,
    },
  }, admin)).id;
  const finishedKey = `finished:${variantId}:${bomId}`;
  const compKey = `component:${compId}`;
  const matKey = `material:${spec.material}:${spec.color}:${spec.appearance}`;
  await setInv(finishedKey, 0);
  await setInv(compKey, 0);
  await setInv(matKey, 100);

  // Cô lập cửa sổ FIFO của kịch bản giao việc với các đơn chưa đóng gói còn lại từ test trước trong cùng DB.
  const prevSince = process.env.MINHLAB_PRODUCTION_ORDERS_SINCE;
  const { rows: [{ cutoff }] } = await pool.query("SELECT (now() + interval '5 milliseconds') AS cutoff");
  await new Promise(resolve => setTimeout(resolve, 25));
  process.env.MINHLAB_PRODUCTION_ORDERS_SINCE = new Date(cutoff).toISOString();
  try {

  const placePaidOrder = async (customer = owner) => {
    const order = await call('orders', 'POST', {
      ...orderInput,
      items: [{ ...orderInput.items[0], productVariantId: variantId, quantity: 1 }],
    }, customer.cookie);
    assert.equal(order.status, 201, JSON.stringify(order.body));
    const orderNumber = order.body.data.orderNumber;
    assert.equal(
      (await call('verify', 'POST', { orderNumber, review: await paymentReview(orderNumber, admin.cookie) }, admin.cookie)).status,
      200,
    );
    const row = (await pool.query(
      'SELECT i.id AS item_id, o.id AS order_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.order_number=$1',
      [orderNumber],
    )).rows[0];
    return { orderNumber, orderId: row.order_id, itemId: row.item_id };
  };

  // 1. Solo owner E2E: IN_STOCK (packing only) + MADE_TO_ORDER (full lifecycle) with ALL assigned_*_id = NULL.
  await check('solo ADMIN completes IN_STOCK and MADE_TO_ORDER with zero assignments and records performer columns cleanly', async () => {
    // 1a. IN_STOCK path (packing only, no print job).
    await setInv(finishedKey, 1);
    await pool.query("UPDATE products SET production_mode='IN_STOCK' WHERE slug=$1", [product.slug]);
    let inStockOrder;
    try {
      inStockOrder = await placePaidOrder(owner);
    } finally {
      await pool.query("UPDATE products SET production_mode='MADE_TO_ORDER' WHERE slug=$1", [product.slug]);
    }
    await ok({ action: 'PACK', id: inStockOrder.itemId }, admin);
    await ok({ action: 'READY', id: inStockOrder.itemId }, admin);
    const inStockReq = (await pool.query(
      'SELECT assigned_packer_id, packed_by, dispatch_ready_by FROM production_requirements WHERE order_item_id=$1',
      [inStockOrder.itemId],
    )).rows[0];
    assert.deepEqual(inStockReq, {
      assigned_packer_id: null,
      packed_by: admin.body.data.id,
      dispatch_ready_by: admin.body.data.id,
    });
    assert.equal(
      (await call('admin', 'PATCH', {
        orderNumber: inStockOrder.orderNumber,
        newStatus: 'SHIPPED',
        handoff: { carrierName: 'Solo Carrier', trackingNumber: 'SOLO-IN-STOCK-1' },
      }, admin.cookie)).status,
      200,
    );
    assert.equal(
      (await call('admin', 'PATCH', { orderNumber: inStockOrder.orderNumber, newStatus: 'COMPLETED' }, admin.cookie)).status,
      200,
    );

    // 1b. MADE_TO_ORDER path purely by solo ADMIN.
    const mto = await placePaidOrder(owner);
    const plan = await ok({
      action: 'PROPOSE',
      itemIds: [mto.itemId],
      checkIds: [check1Id],
      startAt: new Date(Date.now() + 2000).toISOString(),
    }, admin);
    await ok({ action: 'APPROVE', id: plan.id, revision: 1, note: 'Chủ shop tự duyệt và làm' }, admin);
    const job = (await workspace(admin)).jobs.find(j => j.supplies.some(s => s.itemId === mto.itemId));
    assert.ok(job);
    assert.equal(job.assignedOperatorId, null);
    assert.equal(job.assignedQcId, null);
    await ok({ action: 'START', id: job.id }, admin);
    await ok({ action: 'FINISH', id: job.id }, admin);
    await ok({ action: 'QC_READY', id: job.id }, admin);
    await ok({
      action: 'QC',
      id: job.id,
      results: job.supplies.map(s => ({ supplyId: s.id, good: s.quantity, failed: 0 })),
    }, admin);
    await ok({ action: 'PACK', id: mto.itemId }, admin);
    await ok({ action: 'READY', id: mto.itemId }, admin);
    const jobRow = (await pool.query(
      'SELECT assigned_operator_id, assigned_qc_id, started_by, finished_by FROM production_jobs WHERE id=$1',
      [job.id],
    )).rows[0];
    assert.deepEqual(jobRow, {
      assigned_operator_id: null,
      assigned_qc_id: null,
      started_by: admin.body.data.id,
      finished_by: admin.body.data.id,
    });
    const qcRow = (await pool.query(
      'SELECT inspected_by FROM quality_inspections WHERE production_job_id=$1',
      [job.id],
    )).rows[0];
    assert.equal(qcRow.inspected_by, admin.body.data.id);
    const reqRow = (await pool.query(
      'SELECT assigned_packer_id, packed_by, dispatch_ready_by FROM production_requirements WHERE order_item_id=$1',
      [mto.itemId],
    )).rows[0];
    assert.deepEqual(reqRow, {
      assigned_packer_id: null,
      packed_by: admin.body.data.id,
      dispatch_ready_by: admin.body.data.id,
    });
  });

  // 2. Hiring An, Bình, Cường: newly promoted WORKSHOP_OPERATOR starts with completely empty "Việc của tôi".
  const registerStaff = async (email, fullName) => {
    const reg = await call('register', 'POST', account(email, fullName));
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    const granted = await call('teamAccounts', 'PATCH', {
      userId: reg.body.data.id,
      role: 'WORKSHOP_OPERATOR',
      expectedRoles: ['CUSTOMER'],
      reason: 'Tuyển nhân viên vận hành xưởng',
    }, admin.cookie);
    assert.equal(granted.status, 200, JSON.stringify(granted.body));
    return reg;
  };
  const an = await registerStaff('an-deleg@example.test', 'Nguyễn Văn An');
  const binh = await registerStaff('binh-deleg@example.test', 'Trần Thị Bình');
  const cuong = await registerStaff('cuong-deleg@example.test', 'Lê Minh Cường');

  await check('hiring: new WORKSHOP_OPERATOR sees empty Việc của tôi and gets uniform 403 on shop-wide tools and guessed IDs', async () => {
    const prod = await workspace(an);
    assert.deepEqual(prod.jobs, []);
    assert.deepEqual(prod.items, []);
    assert.deepEqual(prod.plans, []);
    assert.deepEqual(prod.custom.items, []);
    assert.deepEqual(prod.custom.batches, []);
    assert.deepEqual(prod.operators, []);
    const reqs = await call('printRequests', 'GET', undefined, an.cookie);
    assert.equal(reqs.status, 200);
    assert.deepEqual(reqs.body.data.requests, []);
    assert.deepEqual(reqs.body.data.reviewers, []);
    const orders = await call('workshop', 'GET', undefined, an.cookie);
    assert.equal(orders.status, 200);
    assert.deepEqual(orders.body.data, []);

    // Guessing unknown IDs returns uniform 403 (no existence oracle).
    assert.equal((await command({ action: 'START', id: randomUUID() }, an)).status, 403);
    assert.equal((await command({ action: 'PACK', id: randomUUID() }, an)).status, 403);
    // Shop-wide setup/planning/catalogue tools return 403.
    assert.equal((await call('products', 'GET', undefined, an.cookie)).status, 403);
    assert.equal((await command({ action: 'AUTO_CONFIGURE' }, an)).status, 403);
    assert.equal((await command({ action: 'INVENTORY', stockKey: matKey, quantity: 50, revision: 1 }, an)).status, 403);
  });

  // 3. Delegation on a shared 2-order batch (An prints, Bình QCs, Cường unassigned) + strict JSON privacy inspection.
  await check('delegation on a shared 2-order batch isolates print/QC/packing and exposes zero PII or financials to employees', async () => {
    const o1 = await placePaidOrder(owner);
    const o2 = await placePaidOrder(other);
    const plan = await ok({
      action: 'PROPOSE',
      itemIds: [o1.itemId, o2.itemId],
      checkIds: [check2Id],
      startAt: new Date(Date.now() + 2000).toISOString(),
    }, admin);
    await ok({ action: 'APPROVE', id: plan.id, revision: 1, note: 'Gom mẻ 2 đơn để giao việc' }, admin);
    const job = (await workspace(admin)).jobs.find(j =>
      j.supplies.some(s => s.itemId === o1.itemId) && j.supplies.some(s => s.itemId === o2.itemId),
    );
    assert.ok(job, 'Expected one shared batch across both orders');

    // Assign PRINT -> An (v1 -> v2), then QC -> Bình (v2 -> v3); verify changing QC keeps An as print assignee.
    const a1 = await ok({
      action: 'ASSIGN_JOB',
      id: job.id,
      step: 'PRINT',
      assigneeId: an.body.data.id,
      expectedAssignmentVersion: job.assignmentVersion,
      reason: 'Giao An chạy máy',
    }, admin);
    assert.equal(a1.assignmentVersion, 2);
    // Stale version fails with 409.
    assert.equal((await command({
      action: 'ASSIGN_JOB',
      id: job.id,
      step: 'QC',
      assigneeId: binh.body.data.id,
      expectedAssignmentVersion: 1,
      reason: 'Stale',
    }, admin)).status, 409);
    const a2 = await ok({
      action: 'ASSIGN_JOB',
      id: job.id,
      step: 'QC',
      assigneeId: binh.body.data.id,
      expectedAssignmentVersion: 2,
      reason: 'Giao Bình kiểm tra chất lượng',
    }, admin);
    assert.equal(a2.assignmentVersion, 3);
    const afterAssign = (await pool.query(
      'SELECT assigned_operator_id, assigned_qc_id, assignment_version FROM production_jobs WHERE id=$1',
      [job.id],
    )).rows[0];
    assert.deepEqual(afterAssign, {
      assigned_operator_id: an.body.data.id,
      assigned_qc_id: binh.body.data.id,
      assignment_version: 3,
    });

    // Privacy check on An's and Bình's workspace JSON.
    const anWs = await workspace(an);
    const anJson = JSON.stringify(anWs);
    assert.equal(anWs.jobs.length, 1);
    assert.equal(anWs.jobs[0].id, job.id);
    assert.equal(anWs.jobs[0].readyToProduce, true);
    assert.deepEqual(anWs.plans, []);
    assert.deepEqual(anWs.operators, []);
    for (const forbidden of ['customerEmail', 'customerPhone', 'shippingAddress', 'grandTotal', 'paymentStatus', 'owner@example.test', 'other@example.test']) {
      assert.equal(anJson.includes(forbidden), false, `Employee payload leaked ${forbidden}`);
    }
    const anOrders = (await call('workshop', 'GET', undefined, an.cookie)).body.data;
    const anOrdersJson = JSON.stringify(anOrders);
    for (const forbidden of ['customerEmail', 'customerPhone', 'shippingAddress', 'grandTotal', 'paymentStatus']) {
      assert.equal(anOrdersJson.includes(forbidden), false, `Workshop orders leaked ${forbidden}`);
    }
    // Cường is unassigned and sees zero jobs.
    assert.deepEqual((await workspace(cuong)).jobs, []);
    assert.equal((await command({ action: 'START', id: job.id }, cuong)).status, 403);
    // Bình is QC-only and cannot start print.
    assert.equal((await command({ action: 'START', id: job.id }, binh)).status, 403);

    // An runs print steps directly without claiming; An cannot QC (403).
    await ok({ action: 'START', id: job.id }, an);
    await ok({ action: 'FINISH', id: job.id }, an);
    await ok({ action: 'QC_READY', id: job.id }, an);
    assert.equal((await command({
      action: 'QC',
      id: job.id,
      results: job.supplies.map(s => ({ supplyId: s.id, good: s.quantity, failed: 0 })),
    }, an)).status, 403);

    // Bình performs QC; DB records An as started_by/finished_by and Bình as inspected_by.
    await ok({
      action: 'QC',
      id: job.id,
      results: job.supplies.map(s => ({ supplyId: s.id, good: s.quantity, failed: 0 })),
    }, binh);
    const doneRow = (await pool.query(
      'SELECT started_by, finished_by FROM production_jobs WHERE id=$1',
      [job.id],
    )).rows[0];
    assert.deepEqual(doneRow, { started_by: an.body.data.id, finished_by: an.body.data.id });
    const inspRow = (await pool.query(
      'SELECT inspected_by FROM quality_inspections WHERE production_job_id=$1',
      [job.id],
    )).rows[0];
    assert.equal(inspRow.inspected_by, binh.body.data.id);

    // Delegate packing of order 1 to An; An packs o1, Bình gets 403 on o1, An gets 403 on o2.
    await ok({
      action: 'ASSIGN_PACKING',
      id: o1.itemId,
      assigneeId: an.body.data.id,
      expectedAssignmentVersion: 1,
      reason: 'Giao An đóng gói đơn 1',
    }, admin);
    assert.equal((await command({ action: 'PACK', id: o1.itemId }, binh)).status, 403);
    assert.equal((await command({ action: 'PACK', id: o2.itemId }, an)).status, 403);
    await ok({ action: 'PACK', id: o1.itemId }, an);
    await ok({ action: 'READY', id: o1.itemId }, an);
    const o1Req = (await pool.query(
      'SELECT assigned_packer_id, packed_by, dispatch_ready_by FROM production_requirements WHERE order_item_id=$1',
      [o1.itemId],
    )).rows[0];
    assert.deepEqual(o1Req, {
      assigned_packer_id: an.body.data.id,
      packed_by: an.body.data.id,
      dispatch_ready_by: an.body.data.id,
    });
    // ADMIN completes packing of unassigned order 2 directly.
    await ok({ action: 'PACK', id: o2.itemId }, admin);
    await ok({ action: 'READY', id: o2.itemId }, admin);
  });

  // 4. Owner intervention (ownerTakeover), takeover (assigneeId: null), role revocation, money 403, and concurrency races.
  await check('owner takeover, role revocation, money 403, and concurrent step races preserve consistency and single audit/QC records', async () => {
    const o = await placePaidOrder(owner);
    const plan = await ok({
      action: 'PROPOSE',
      itemIds: [o.itemId],
      checkIds: [check1Id],
      startAt: new Date(Date.now() + 2000).toISOString(),
    }, admin);
    await ok({ action: 'APPROVE', id: plan.id, revision: 1, note: 'Kế hoạch kiểm thử takeover và đồng thời' }, admin);
    const job = (await workspace(admin)).jobs.find(j => j.supplies.some(s => s.itemId === o.itemId));
    await ok({ action: 'ASSIGN_JOB', id: job.id, step: 'PRINT', assigneeId: an.body.data.id, expectedAssignmentVersion: 1, reason: 'Giao An' }, admin);
    await ok({ action: 'ASSIGN_JOB', id: job.id, step: 'QC', assigneeId: binh.body.data.id, expectedAssignmentVersion: 2, reason: 'Giao Bình' }, admin);

    // Money protection while An has active assigned work: all financial & return endpoints return 403.
    assert.equal((await call('payments', 'GET', undefined, an.cookie)).status, 403);
    assert.equal((await call('verify', 'POST', { orderNumber: o.orderNumber, review: { paymentId: randomUUID(), reference: null, transferredAt: null } }, an.cookie)).status, 403);
    assert.equal((await call('reject', 'POST', { orderNumber: o.orderNumber, review: { paymentId: randomUUID(), reference: null, transferredAt: null }, reason: 'No' }, an.cookie)).status, 403);
    assert.equal((await call('paymentProofDownload', 'GET', undefined, an.cookie, undefined, { paymentId: randomUUID(), assetId: randomUUID() })).status, 403);
    assert.equal((await call('returnAction', 'PATCH', { action: 'RECEIVE' }, an.cookie, undefined, { orderNumber: o.orderNumber })).status, 403);

    // Idempotency replay with same key & payload returns 200 cleanly; different payload with same key returns 409.
    const startKey = randomUUID();
    await ok({ action: 'START', id: job.id }, an, startKey);
    await ok({ action: 'START', id: job.id }, an, startKey);
    assert.equal((await command({ action: 'FINISH', id: job.id }, an, startKey)).status, 409);

    // Race An + ADMIN on FINISH concurrently -> [200, 409].
    const finishRace = await Promise.all([
      command({ action: 'FINISH', id: job.id }, an),
      command({ action: 'FINISH', id: job.id }, admin),
    ]);
    assert.deepEqual(finishRace.map(r => r.status).sort(), [200, 409], JSON.stringify(finishRace));
    const finishAudits = (await pool.query(
      "SELECT actor_user_id, new_values FROM audit_logs WHERE entity_id=$1 AND action='JOB_FINISH'",
      [job.id],
    )).rows;
    assert.equal(finishAudits.length, 1);
    if (finishAudits[0].actor_user_id === admin.body.data.id) {
      assert.equal(finishAudits[0].new_values.detail.ownerTakeover, true);
    }

    // ADMIN takes back PRINT assignment (assigneeId: null) -> An loses access immediately (403), Bình's QC stays intact!
    await ok({ action: 'ASSIGN_JOB', id: job.id, step: 'PRINT', assigneeId: null, expectedAssignmentVersion: 3, reason: 'Nhận lại xử lý' }, admin);
    assert.equal((await command({ action: 'QC_READY', id: job.id }, an)).status, 403);
    const afterTakeover = (await pool.query('SELECT assigned_operator_id, assigned_qc_id FROM production_jobs WHERE id=$1', [job.id])).rows[0];
    assert.deepEqual(afterTakeover, { assigned_operator_id: null, assigned_qc_id: binh.body.data.id });

    // ADMIN advances to QC_PENDING, then races Bình + ADMIN on QC concurrently -> [200, 409] and exactly 1 quality_inspections row!
    await ok({ action: 'QC_READY', id: job.id }, admin);
    const qcPayload = { action: 'QC', id: job.id, results: job.supplies.map(s => ({ supplyId: s.id, good: s.quantity, failed: 0 })) };
    const qcRace = await Promise.all([
      command(qcPayload, binh),
      command(qcPayload, admin),
    ]);
    assert.deepEqual(qcRace.map(r => r.status).sort(), [200, 409], JSON.stringify(qcRace));
    assert.equal(
      Number((await pool.query('SELECT count(*) FROM quality_inspections WHERE production_job_id=$1', [job.id])).rows[0].count),
      1,
    );

    // Role revocation immediately blocks previously assigned WORKSHOP_OPERATOR.
    await ok({ action: 'ASSIGN_PACKING', id: o.itemId, assigneeId: binh.body.data.id, expectedAssignmentVersion: 1, reason: 'Giao Bình đóng gói' }, admin);
    const revoked = await call('teamAccounts', 'PATCH', {
      userId: binh.body.data.id,
      role: 'CUSTOMER',
      expectedRoles: ['CUSTOMER', 'WORKSHOP_OPERATOR'],
      reason: 'Thu hồi quyền xưởng',
    }, admin.cookie);
    assert.equal(revoked.status, 200);
    assert.equal((await call('production', 'GET', undefined, binh.cookie)).status, 403);
    assert.equal((await command({ action: 'PACK', id: o.itemId }, binh)).status, 403);
    // ADMIN completes packing directly with ownerTakeover audit!
    await ok({ action: 'PACK', id: o.itemId }, admin);
    await ok({ action: 'READY', id: o.itemId }, admin);
    const packAudit = (await pool.query(
      "SELECT new_values FROM audit_logs WHERE entity_id=$1 AND action='PACKING_TRANSFERRED'",
      [o.itemId],
    )).rows[0];
    assert.equal(packAudit.new_values.detail.ownerTakeover, true);
  });
  } finally {
    if (prevSince === undefined) delete process.env.MINHLAB_PRODUCTION_ORDERS_SINCE;
    else process.env.MINHLAB_PRODUCTION_ORDERS_SINCE = prevSince;
  }
};
