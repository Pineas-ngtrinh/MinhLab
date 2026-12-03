// Lưu lượt chạy Agent để gửi lại yêu cầu không tạo thêm bản nháp trùng.
import { query, withTransaction } from '../../lib/db';
import { AppError } from '../../lib/errors';

interface RunClaim {
    id: string;
    scopeIds: string[];
    planId: string | null;
    replayed: boolean;
    operationSuffix: string;
}

function replacementSuffix(runId: string, deletedPlanId: string | null) {
    return deletedPlanId ? `${runId}-${deletedPlanId.slice(0, 8)}` : runId;
}

export const productionAgentRepository = {
    // Cùng khóa yêu cầu chỉ có một lượt xử lý tại một thời điểm.
    async claim(input: {
        key: string;
        hash: string;
        scopeIds: string[];
        eventId: string | null;
        requestedBy: string | null;
        model: string | null;
    }): Promise<RunClaim> {
        return withTransaction(async (c) => {
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`production-agent:${input.key}`]);
            let prior = (await c.query<{
                id: string;
                request_hash: string;
                scope_ids: string[];
                plan_id: string | null;
                lease_active: boolean;
                attempts: number;
                plan_deleted: boolean;
            }>(`SELECT r.id,r.request_hash,r.scope_ids,r.plan_id,r.lease_until>now() AS lease_active,r.attempts,
                COALESCE(p.deleted_at IS NOT NULL,false) AS plan_deleted
                FROM production_agent_runs r LEFT JOIN production_plans p ON p.id=r.plan_id
                WHERE r.request_key=$1 FOR UPDATE OF r`, [input.key])).rows[0];
            if (prior) {
                if (prior.request_hash !== input.hash)
                    throw new AppError('Khóa yêu cầu AI đã dùng với phạm vi/nội dung khác.', 409);
                // Trả lại bản nháp cũ nếu Admin chưa xóa bản đó.
                if (prior.plan_id && !prior.plan_deleted)
                    return { id: prior.id, scopeIds: prior.scope_ids, planId: prior.plan_id, replayed: true, operationSuffix: prior.id };
                let deletedAnchor = prior.plan_deleted ? prior.plan_id : null;
                let suffix = replacementSuffix(prior.id, deletedAnchor);
                // Phục hồi sau sự cố chỉ nhận lại bản nháp chưa bị xóa; nếu bản đó đã bị xóa thì sinh hậu tố mới.
                for (let step = 0; step < 5; step++) {
                    const committed = (await c.query<{
                        plan_id: string;
                        deleted: boolean;
                    }>(`SELECT o.result->>'id' AS plan_id, (p.deleted_at IS NOT NULL) AS deleted
                        FROM production_operations o JOIN production_plans p ON p.id=(o.result->>'id')::uuid
                        WHERE o.operation_key IN ($1,$2) AND o.actor_id='production-agent'
                        ORDER BY o.created_at DESC LIMIT 1`, [`agent-draft-${suffix}`, `agent-local-draft-${suffix}`])).rows[0];
                    if (!committed) break;
                    if (!committed.deleted) {
                        await c.query("UPDATE production_agent_runs SET status='SUCCEEDED',plan_id=$2,lease_until=NULL WHERE id=$1", [prior.id, committed.plan_id]);
                        return {
                            id: prior.id,
                            scopeIds: prior.scope_ids,
                            planId: committed.plan_id,
                            replayed: true,
                            operationSuffix: suffix
                        };
                    }
                    deletedAnchor = committed.plan_id;
                    suffix = replacementSuffix(prior.id, deletedAnchor);
                }

                // Lượt trước còn trong thời gian giữ xử lý thì không chạy chồng lên.
                if (prior.lease_active)
                    throw new AppError('Agent đang xử lý yêu cầu này. Hãy thử tải lại sau.', 409);
                const replacingDeleted = deletedAnchor !== null;
                if (!replacingDeleted && prior.attempts >= 5)
                    throw new AppError('Yêu cầu AI đã dừng sau năm lần thử; cần người phụ trách kiểm tra.', 409);
                const nextAttempts = replacingDeleted ? 1 : prior.attempts + 1;
                await c.query("UPDATE production_agent_runs SET status='FAILED',plan_id=COALESCE($4,plan_id),model=$2,attempts=$3,lease_until=now()+interval '2 minutes' WHERE id=$1", [prior.id, input.model, nextAttempts, deletedAnchor]);
                return { id: prior.id, scopeIds: prior.scope_ids, planId: null, replayed: false, operationSuffix: suffix };
            }
            else {
                const inserted = (await c.query<{
                    id: string;
                }>(`INSERT INTO production_agent_runs(event_id,model,status,request_key,request_hash,scope_ids,requested_by,attempts,lease_until)
     VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,1,now()+interval '2 minutes') RETURNING id`, [input.eventId, input.model, 'FAILED', input.key, input.hash, JSON.stringify(input.scopeIds), input.requestedBy])).rows[0];
                prior = {
                    id: inserted.id,
                    request_hash: input.hash,
                    scope_ids: input.scopeIds,
                    plan_id: null,
                    lease_active: true,
                    attempts: 1,
                    plan_deleted: false
                };
            }
            return { id: prior.id, scopeIds: prior.scope_ids, planId: null, replayed: false, operationSuffix: prior.id };
        });
    },

    // Lấy số đơn, số mẻ và số vấn đề để giải thích kết quả trên giao diện.
    async totals(id: string) {
        const { rows } = await query<{ orders: number; batches: number; blockers: number }>(`SELECT
          (SELECT count(DISTINCT order_id)::int FROM order_items WHERE id::text IN (SELECT jsonb_array_elements_text(body->'itemIds'))) AS orders,
          jsonb_array_length(body->'jobs') AS batches,jsonb_array_length(body->'blockers') AS blockers FROM production_plans WHERE id=$1`, [id]);
        return rows[0];
    },

    async finish(id: string, planId: string, hash: string) {
        await query("UPDATE production_agent_runs SET status='SUCCEEDED',plan_id=$2,snapshot_hash=$3,lease_until=NULL WHERE id=$1", [id, planId, hash]);
    },

    async fail(id: string) {
        await query("UPDATE production_agent_runs SET status='FAILED',lease_until=NULL WHERE id=$1", [id]);
    },

    async audit(id: string, actorId: string) {
        await query("INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id) VALUES($1,'AGENT_RUN_REQUESTED','PRODUCTION',$2)", [actorId, id]);
    },
};
