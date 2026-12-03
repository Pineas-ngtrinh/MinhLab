// Chạy nền: tìm các đơn đến lượt gom mẻ rồi nhờ Agent lập bản nháp cho Admin.
const { createHash, randomUUID } = require('node:crypto');
const { createPool } = require('../lib/database.cjs');
require('../lib/register-typescript.cjs');
const { batchingDue } = require('../../src/domain/production/batch-trigger.ts');
const { runProductionAgent } = require('../../src/server/production-agent.ts');
const { ProductionService } = require('../../src/server/production.ts');
const { planningScopes } = require('../../src/domain/production/order-scope.ts');
const { productionPlanningSince } = require('../../src/server/production-scope.ts');

// Giữ một sự kiện trong hai phút; worker khác bỏ qua sự kiện đang được xử lý.
async function claim(pool) {
  const token = randomUUID();
  await pool.query("UPDATE production_events SET status='FAILED',lease_token=NULL,lease_until=NULL WHERE status='PROCESSING' AND attempts>=5 AND lease_until<=now()");
  const r = await pool.query(`UPDATE production_events SET status='PROCESSING',attempts=attempts+1,lease_token=$1,lease_until=now()+interval '2 minutes'
 WHERE id=(SELECT id FROM production_events WHERE attempts<5 AND ((status='PENDING' AND retry_after<=now()) OR (status='PROCESSING' AND lease_until<=now())) ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
 RETURNING id,attempts`, [token]);
  return r.rows[0] ? { ...r.rows[0], token } : null;
}

async function deliver(pool, limit = 10, dependencies = {}) {
  if (process.env.MINHLAB_PRODUCTION_WORKER_ENABLED !== 'true') return { status: 'DISABLED', processed: 0 };

  // Chỉ gom khi đủ số đơn hoặc đã chờ quá thời gian cấu hình.
  const since = productionPlanningSince();
  const min = Number(process.env.MINHLAB_BATCH_MIN_ORDERS ?? 3), hours = Number(process.env.MINHLAB_BATCH_MAX_WAIT_HOURS ?? 24);
  if (!Number.isSafeInteger(min) || min < 1 || min > 100 || !Number.isFinite(hours) || hours <= 0) throw Error('Cấu hình ngưỡng gom mẻ không hợp lệ.');

  const workspace = dependencies.workspace ?? (() => ProductionService.workspace());
  const run = dependencies.runAgent ?? runProductionAgent;
  const now = dependencies.now ?? Date.now;
  let processed = 0, eventsClaimed = 0, candidateScopes = 0, deferredByThreshold = 0, scopesEvaluated = 0, plansProposed = 0, skippedUnchanged = 0;
  const skippedByReason = { rejected: 0, existingPending: 0, waitingData: 0, replay: 0 };

  while (processed < limit) {
    const event = await claim(pool);
    if (event) eventsClaimed++;
    try {
      // Băm dữ liệu xưởng để nhận ra khi nào cần lập lại kế hoạch.
      const { plans, variants: _variants, ...snapshot } = await workspace();
      const snapshotHash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
      // Chia đơn theo từng đợt 2 ngày (FIFO) để kế hoạch gọn và dễ duyệt.
      const waveDays = Number(process.env.MINHLAB_BATCH_WAVE_DAYS ?? 2);
      const allScopes = planningScopes(snapshot, since, 100, undefined, Number.isFinite(waveDays) && waveDays > 0 ? waveDays : 2);
      candidateScopes += allScopes.length;
      const scopes = allScopes.filter(items => batchingDue(items, now(), min, hours));
      deferredByThreshold += allScopes.length - scopes.length;
      scopesEvaluated += scopes.length;

      for (const items of scopes) {
        const itemIds = items.map(item => item.id);
        const matchingPlans = plans.filter(plan => plan.snapshotHash === snapshotHash &&
          plan.body.itemIds.length === itemIds.length && itemIds.every(id => plan.body.itemIds.includes(id)));
        // Tự lập lại nếu bản nháp cũ còn chứa mã chặn thời gian đã bỏ; giữ nguyên bản chờ duyệt hoặc bản đã từ chối hợp lệ.
        const hasLegacyScheduleBlocker = plan => plan.status === 'WAITING_DATA' && (plan.body.blockers ?? []).some(code => /^(ACTIVE_JOB_OVERRUN|RESOURCE_SCHEDULE_UNKNOWN|SCHEDULE_UNCONFIRMED|SCHEDULE_CONFLICT)/.test(String(code)));
        const skipReason = matchingPlans.some(plan => plan.status === 'PENDING_APPROVAL') ? 'existingPending'
          : matchingPlans.some(plan => plan.status === 'WAITING_DATA' && !hasLegacyScheduleBlocker(plan)) ? 'waitingData'
            : matchingPlans.some(plan => plan.status === 'REJECTED') ? 'rejected'
              : null;
        if (!skipReason) {
          const retired = matchingPlans.filter(plan => plan.status === 'STALE' || hasLegacyScheduleBlocker(plan))
            .map(plan => ({ id: plan.id, revision: plan.revision, status: plan.status })).sort((a, b) => String(a.id).localeCompare(String(b.id)));
          const scopeHash = createHash('sha256').update(JSON.stringify({ snapshotHash, itemIds, ...(retired.length ? { retired } : {}) })).digest('hex');
          const outcome = await run({ itemIds, key: `sweep-${scopeHash}` });
          // Chỉ tăng plansProposed khi thực sự lưu được phương án mới (không tính replay).
          const actuallyCreated = outcome && typeof outcome === 'object' && 'created' in outcome ? outcome.created === true : true;
          if (actuallyCreated) plansProposed++;
          else {
            skippedUnchanged++;
            skippedByReason.replay++;
          }
        } else {
          skippedUnchanged++;
          skippedByReason[skipReason]++;
        }
      }

      if (event) await pool.query("UPDATE production_events SET status='SENT',processed_at=now(),lease_token=NULL,lease_until=NULL WHERE id=$1 AND lease_token=$2", [event.id, event.token]);
    } catch (error) {
      if (!event) throw error;
      // Có lỗi thì chờ năm phút thử lại; dừng sau năm lần để tránh lặp mãi.
      await pool.query("UPDATE production_events SET status=CASE WHEN attempts>=5 THEN 'FAILED' ELSE 'PENDING' END,retry_after=now()+interval '5 minutes',lease_token=NULL,lease_until=NULL WHERE id=$1 AND lease_token=$2", [event.id, event.token]);
    }
    processed++;
    // Kể cả khi không có sự kiện mới, đơn chờ lâu vẫn được quét 1 lượt mỗi lần worker chạy.
    if (!event) break;
  }
  return {
    status: 'DONE',
    processed,
    eventsClaimed,
    candidateScopes,
    deferredByThreshold,
    scopesEvaluated,
    plansProposed,
    skippedUnchanged,
    skippedByReason
  };
}

// Chỉ mở kết nối database khi chạy file trực tiếp, không mở khi được test import.
if (require.main === module) {
  const pool = createPool();
  deliver(pool).then(r => process.stdout.write(`${JSON.stringify(r)}\n`)).catch(() => {
    process.stderr.write('Không thể chạy production agent worker.\n');
    process.exitCode = 1;
  }).finally(async () => {
    await pool.end();
    if (globalThis.minhlabPgPool) await globalThis.minhlabPgPool.end();
  });
}

module.exports = { claim, deliver };
