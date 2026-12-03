/**
 * Luồng agent: chốt phạm vi đơn → gom mẻ → lập nháp → lưu để Admin duyệt.
 * AI chỉ đề xuất; hệ thống kiểm tra tồn kho, lịch máy và quyền thực hiện.
 */
import { createHash } from 'node:crypto';
import { ProductionService } from './production';
import { productionAgentConfig, runConfiguredProductionAgent } from '../integrations/production/openai-agent';
import { productionAgentRepository } from '../repositories/production/agent.repository';
import { explainPlan } from '../integrations/production/plan-explanation';
import { AppError } from '../lib/errors';
import { planDynamicBatches, preferBatchPlan, suggestBatchChecks } from '../domain/production/planning';
import { agentMetadata } from '../integrations/production/agent-metadata';
import { productionIds, productionRecord } from '../lib/production-validation';

export { agentMetadata } from '../integrations/production/agent-metadata';

// Kiểm tra đề xuất chỉ gồm những dòng hàng đã giao cho agent.
function selectedDraft(value: unknown, scopeIds: string[]) {
    let record: Record<string, unknown>;
    try {
        record = productionRecord(value);
    }
    catch {
        throw new AppError('AI trả về kế hoạch không đúng định dạng.', 502);
    }
    if (Object.keys(record).length !== 2 || !Array.isArray(record.itemIds) || !Array.isArray(record.checkIds))
        throw new AppError('AI trả về kế hoạch không đúng định dạng.', 502);
    let itemIds: string[];
    let checkIds: string[];
    try {
        itemIds = productionIds(record.itemIds);
        checkIds = record.checkIds.length ? productionIds(record.checkIds, false) : [];
    }
    catch {
        throw new AppError('AI trả về mã đơn hoặc mẻ in không hợp lệ.', 502);
    }
    if (itemIds.length !== scopeIds.length || itemIds.some(id => !scopeIds.includes(id)))
        throw new AppError('AI đề xuất mặt hàng ngoài phạm vi được giao.', 502);
    return { itemIds, checkIds };
}

function planReference(value: unknown): { id: string } {
    if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string')
        throw new AppError('Chưa lưu được kế hoạch in.', 500);
    return { id: value.id };
}

// Điểm vào chung cho nút chạy Agent trên website và worker chạy nền.
export async function runProductionAgent(input: {
    itemIds: string[];
    startAt?: string;
    key: string;
    requestedBy?: string;
    eventId?: string;
}) {
    const config = productionAgentConfig();

    // Khóa yêu cầu giúp lần gửi lại nhận cùng bản nháp, tránh tạo kế hoạch trùng.
    const requestKey = input.eventId ? `event-${input.eventId}` : createHash('sha256').update(JSON.stringify({ actor: input.requestedBy, key: input.key })).digest('hex');
    const requestHash = createHash('sha256').update(JSON.stringify(input.eventId ? { eventId: input.eventId } : { itemIds: input.itemIds, startAt: input.startAt, requestedBy: input.requestedBy })).digest('hex');
    const run = await productionAgentRepository.claim({
        key: requestKey,
        hash: requestHash,
        scopeIds: input.itemIds,
        eventId: input.eventId ?? null,
        requestedBy: input.requestedBy ?? null,
        model: config?.model ?? null
    });
    if (run.planId)
        return { id: run.planId, created: false };

    const runId = run.id;
    const opSuffix = run.operationSuffix;
    if (input.requestedBy)
        await productionAgentRepository.audit(runId, input.requestedBy);

    try {
        // Chốt định mức linh kiện (BOM) cho đơn rồi đọc dữ liệu xưởng hiện tại.
        const actor = { id: 'production-agent', role: 'AGENT' as const };
        await ProductionService.prepare(actor, `agent-prepare-${opSuffix}`, run.scopeIds);
        const startAt = input.startAt ?? new Date().toISOString();
        let s = await ProductionService.workspace();

        // Gom linh kiện cùng quy cách và kiểm tra có vừa bàn in không.
        const dynamicBatches = planDynamicBatches(s, run.scopeIds, startAt);
        let createdDynamicCheck = false;
        for (const batch of dynamicBatches) {
            if (s.checks.some(c => !c.revoked && c.code === batch.code)) continue;
            await ProductionService.saveCheck(actor, `agent-check-${batch.code}`, batch);
            createdDynamicCheck = true;
        }
        if (createdDynamicCheck) {
            s = await ProductionService.workspace();
        }

        // Chỉ gửi thông tin cần để xếp mẻ, không gửi file, thông tin khách hay giá tiền.
        const metadata = agentMetadata(s, run.scopeIds);
        const hash = createHash('sha256').update(JSON.stringify(metadata)).digest('hex');
        const localChecks = suggestBatchChecks(s, run.scopeIds, startAt);

        // Đề xuất từ AI và đề xuất tính tại máy đều đi qua bước lưu nháp này.
        async function saveDraft(key: string, checks: string[]) {
            return planReference(await ProductionService.propose(actor, key, run.scopeIds, checks, startAt, undefined, !input.startAt));
        }

        const localDraft = () => saveDraft(`agent-local-draft-${opSuffix}`, localChecks);
        let result: { id: string };
        let providerFallback = false;

        // Có cấu hình AI thì cho đọc dữ liệu rồi đề xuất; nếu không, tự tính phương án nội bộ.
        if (config) {
            let coreDraftError: unknown;
            try {
                result = await runConfiguredProductionAgent(config, {
                    read: async () => metadata,
                    draft: async value => {
                        const draft = selectedDraft(value, run.scopeIds);
                        // So phương án AI với phương án nội bộ bằng cùng hàm chấm kế hoạch.
                        const checks = draft.checkIds.length ? preferBatchPlan(s, run.scopeIds, startAt, localChecks, draft.checkIds) : localChecks;
                        try {
                            return await saveDraft(`agent-draft-${opSuffix}`, checks);
                        }
                        catch (error) {
                            coreDraftError = error;
                            throw error;
                        }
                    },
                });
            }
            catch (error) {
                // Dịch vụ AI lỗi 502/503 thì dùng cách tính nội bộ; lỗi nghiệp vụ vẫn phải trả về.
                if (error === coreDraftError || !(error instanceof AppError) || (error.status !== 502 && error.status !== 503))
                    throw error;
                providerFallback = true;
                result = await localDraft();
            }
        }
        else {
            result = await localDraft();
        }

        // Ghi kết quả để truy vết và tạo lời giải thích; bước này chưa duyệt hay chạy máy.
        await productionAgentRepository.finish(runId, result.id, hash);
        const saved = await productionAgentRepository.totals(result.id).catch(() => null);
        if (!saved) return { id: result.id, created: true };
        const explanation = await explainPlan(saved, providerFallback ? null : config);
        return {
            id: result.id,
            created: true,
            explanation: providerFallback ? `AI chưa phản hồi; đã dùng bộ tối ưu nội bộ. ${explanation}` : explanation
        };
    }
    catch (error) {
        await productionAgentRepository.fail(runId);
        throw error;
    }
}
