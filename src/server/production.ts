// Ghép dependency phía server cho bàn làm việc và thao tác lập kế hoạch sản xuất catalogue.
import { createHash } from 'node:crypto';
import { productionBatchPolicy, productionPlanningSince } from './production-scope';
import { withTransaction } from '../lib/db';
import { createProductionService } from '../services/production/production.service';
import { PostgresProductionWriter, lockProduction } from '../repositories/production/production.repository';
import { readFileReviewers } from '../repositories/print-requests/print-request.repository';
import { canPack, checkProblems, eligible, hasEarlierUnfinishedOrder } from '../domain/production/planning';
import { productionRecord, productionNumber, productionIds, parseRevision, parseTechnicalCheck, parsePrinter, productionDate } from '../lib/production-validation';
import { textField } from '../lib/request-validation';
import { uuidField } from '../lib/catalog-validation';
import type { ProductionActor } from '../services/production/production.ports';
import { AppError } from '../lib/errors';
import { CustomProduction } from './custom-production';
import { productionAgentConfig } from '../integrations/production/openai-agent';
import { productionTelegramNotifications } from '../integrations/notifications/production-telegram';
export const ProductionService = createProductionService({
    planningSince: productionPlanningSince,
    transaction: operation => withTransaction(async (client) => {
        await lockProduction(client);
        return operation(new PostgresProductionWriter(client, productionPlanningSince), productionTelegramNotifications(client));
    }),
    hash: value => createHash('sha256').update(JSON.stringify(value)).digest('hex'), now: () => new Date().toISOString(),
});
export async function productionWorkspace(actor: {
    id: string;
    role: string;
}) {
    const full = await ProductionService.workspace();
    const customFull = await CustomProduction.view(actor);
    const planningSince = productionPlanningSince();
    const serverTime = new Date().toISOString();
    const agent = { status: productionAgentConfig() ? 'CONFIGURED' as const : 'WAITING_CONFIGURATION' as const, message: productionAgentConfig() ? 'AI hỗ trợ đề xuất bản nháp từ metadata sản xuất đã được cấp quyền. Core kiểm tra điều kiện; người có quyền vẫn duyệt trước khi phân công.' : 'Bộ tối ưu nội bộ dùng dữ liệu xưởng đã xác nhận; không gửi dữ liệu ra ngoài. Người có quyền vẫn duyệt kế hoạch trước khi phân công.' };

    // Đánh dấu chính xác điều kiện sẵn sàng sản xuất / sẵn sàng đóng gói dựa trên toàn bộ trạng thái xưởng.
    const printingPrinterIds = new Set([
        ...full.jobs.filter(j => j.status === 'PRINTING').map(j => j.printerId),
        ...customFull.batches.filter(b => b.status === 'PRINTING').map(b => b.printerId),
    ]);
    const jobReadyToProduce = (j: (typeof full.jobs)[number]) => {
        if (j.status !== 'QUEUED') return false;
        const hold = full.holds.find(h => h.id === j.holdId);
        const printer = full.printers.find(p => p.id === j.printerId);
        if (!hold || printer?.status !== 'AVAILABLE' || printingPrinterIds.has(j.printerId)) return false;
        if (!full.checks.some(c => c.id === j.check.id && !c.revoked)) return false;
        if (checkProblems(j.check, full).length > 0) return false;
        return j.supplies.every(a => full.items.some(i => i.id === a.itemId && eligible(i)));
    };
    const itemPackingFlags = (i: (typeof full.items)[number]) => {
        const waitsForEarlierOrder = hasEarlierUnfinishedOrder(full, i, planningSince);
        const hasOpenJob = full.jobs.some(j => j.supplies.some(a => a.itemId === i.id) && !['COMPLETED', 'FAILED', 'CANCELLED'].includes(j.status));
        const packingReady = !i.dispatchReadyAt && !waitsForEarlierOrder && !hasOpenJob && canPack(full, i);
        return { waitsForEarlierOrder, packingReady };
    };
    const customBatchReadyToProduce = (b: (typeof customFull.batches)[number]) => {
        if (b.status !== 'QUEUED') return false;
        const item = customFull.items.find(i => i.id === b.itemId);
        if (!item || item.paymentStatus !== 'PAID' || !item.fileReady || !['CONFIRMED', 'IN_PRODUCTION'].includes(item.orderStatus)) return false;
        const printer = full.printers.find(p => p.id === b.printerId);
        if (printer?.status !== 'AVAILABLE' || printingPrinterIds.has(b.printerId)) return false;
        return full.revisions.some(r => r.id === b.profileId && r.status === 'PUBLISHED');
    };
    const customItemPackingReady = (item: (typeof customFull.items)[number]) => {
        if (item.readyAt) return false;
        const batches = customFull.batches.filter(b => b.itemId === item.id);
        return item.paymentStatus === 'PAID'
            && ['CONFIRMED', 'IN_PRODUCTION'].includes(item.orderStatus)
            && batches.reduce((n, b) => n + b.good, 0) === item.quantity
            && batches.every(b => ['FAILED', 'COMPLETED', 'CANCELLED'].includes(b.status));
    };

    if (actor.role === 'ADMIN') {
        return {
            ...full,
            items: full.items.map(i => ({ ...i, ...itemPackingFlags(i) })),
            jobs: full.jobs.map(j => ({ ...j, readyToProduce: jobReadyToProduce(j) })),
            planningSince,
            batchPolicy: productionBatchPolicy(),
            serverTime,
            operators: await readFileReviewers(),
            custom: {
                items: customFull.items.map(i => ({ ...i, canDownloadFile: true, packingReady: customItemPackingReady(i) })),
                batches: customFull.batches.map(b => ({ ...b, readyToProduce: customBatchReadyToProduce(b) })),
            },
            agent,
        };
    }

    // WORKSHOP_OPERATOR chỉ nhận đúng phần "Việc của tôi" đã lọc ở phía server; không lộ hàng đợi toàn xưởng hay dữ liệu nhân sự/tài chính.
    const activeBatchStatuses = ['QUEUED', 'PRINTING', 'POST_PROCESSING', 'QC_PENDING'];
    const myJobs = full.jobs
        .filter(j => (j.assignedOperatorId === actor.id && ['QUEUED', 'PRINTING', 'POST_PROCESSING'].includes(j.status))
            || (j.assignedQcId === actor.id && activeBatchStatuses.includes(j.status)))
        .map(j => ({
            ...j,
            assignedOperatorId: j.assignedOperatorId === actor.id ? actor.id : null,
            assignedQcId: j.assignedQcId === actor.id ? actor.id : null,
            readyToProduce: jobReadyToProduce(j),
        }));
    const jobItemIds = new Set(myJobs.flatMap(j => j.supplies.map(s => s.itemId)));
    const myItems = full.items
        .filter(i => jobItemIds.has(i.id) || (i.assignedPackerId === actor.id && !i.dispatchReadyAt))
        .map(i => {
            const { paymentStatus: _ps, paymentTiming: _pt, ...safeItem } = i;
            void _ps;
            void _pt;
            return {
                ...safeItem,
                assignedPackerId: i.assignedPackerId === actor.id ? actor.id : null,
                ...itemPackingFlags(i),
            };
        });
    const myCustomBatches = customFull.batches
        .filter(b => (b.assignedOperatorId === actor.id && ['QUEUED', 'PRINTING', 'POST_PROCESSING'].includes(b.status))
            || (b.assignedQcId === actor.id && activeBatchStatuses.includes(b.status)))
        .map(b => ({
            ...b,
            assignedOperatorId: b.assignedOperatorId === actor.id ? actor.id : null,
            assignedQcId: b.assignedQcId === actor.id ? actor.id : null,
            readyToProduce: customBatchReadyToProduce(b),
        }));
    const myCustomBatchItemIds = new Set(myCustomBatches.map(b => b.itemId));
    const myCustomItems = customFull.items
        .filter(i => myCustomBatchItemIds.has(i.id) || (i.assignedPackerId === actor.id && !i.readyAt))
        .map(i => {
            const itemBatches = myCustomBatches.filter(b => b.itemId === i.id);
            const canDownloadFile = i.paymentStatus === 'PAID'
                && ['CONFIRMED', 'IN_PRODUCTION'].includes(i.orderStatus)
                && i.fileReady
                && itemBatches.some(b => (b.assignedOperatorId === actor.id && ['QUEUED', 'PRINTING', 'POST_PROCESSING'].includes(b.status))
                    || (b.assignedQcId === actor.id && b.status === 'QC_PENDING'));
            const { paymentStatus: _cps, fileId: rawFileId, fileHash: rawFileHash, ...safeCustom } = i;
            void _cps;
            return {
                ...safeCustom,
                reviewerId: null,
                ...(canDownloadFile ? { fileId: rawFileId, fileHash: rawFileHash } : {}),
                canDownloadFile,
                assignedPackerId: i.assignedPackerId === actor.id ? actor.id : null,
                packingReady: customItemPackingReady(i),
            };
        });
    const neededPrinterIds = new Set([...myJobs.map(j => j.printerId), ...myCustomBatches.map(b => b.printerId)]);
    const neededComponentIds = new Set(myJobs.flatMap(j => j.supplies.map(s => s.componentRevisionId).filter((id): id is string => Boolean(id))));
    const neededVariantIds = new Set(myItems.map(i => i.variantId));
    const myJobIds = new Set(myJobs.map(j => j.id));
    return {
        revisions: full.revisions.filter(r => r.kind === 'COMPONENT' && neededComponentIds.has(r.id)),
        items: myItems,
        inventory: [],
        checks: [],
        printers: full.printers.filter(p => neededPrinterIds.has(p.id)),
        supplies: full.supplies.filter(s => s.jobId !== null && myJobIds.has(s.jobId)),
        holds: [],
        jobs: myJobs,
        plans: [],
        variants: full.variants.filter(v => neededVariantIds.has(v.id)),
        operators: [],
        serverTime,
        custom: { items: myCustomItems, batches: myCustomBatches },
        agent,
    };
}
/** Single HTTP boundary parses every command; core still checks each capability. */
export async function executeProduction(value: unknown, actor: ProductionActor, keyValue: string | null) {
    const key = textField(keyValue, 'Idempotency-Key', 120);
    if (!/^[A-Za-z0-9_-]{16,120}$/.test(key))
        throw new AppError('Idempotency-Key cần 16–120 ký tự chữ/số/gạch ngang.');
    const v = productionRecord(value);
    const id = () => uuidField(v.id);
    const rev = () => productionNumber(v.revision, 'Revision', 1);
    switch (v.action) {
        case 'SAVE_REVISION': return ProductionService.saveRevision(actor, key, parseRevision(v.input));
        case 'VERIFY':
        case 'PUBLISH':
        case 'REVOKE': return ProductionService.revisionAction(actor, key, id(), v.action);
        case 'SAVE_PRINTER': return ProductionService.savePrinter(actor, key, parsePrinter(v.input), v.id ? uuidField(v.id) : undefined);
        case 'INVENTORY': return ProductionService.inventory(actor, key, textField(v.stockKey, 'Khóa tồn', 160), productionNumber(v.quantity, 'Lượng chưa phân bổ đạt QC', 0, 1000000, false), productionNumber(v.revision, 'Revision tồn', 0));
        case 'SAVE_CHECK': return ProductionService.saveCheck(actor, key, parseTechnicalCheck(v.input));
        case 'REVOKE_CHECK': return ProductionService.revokeCheck(actor, key, id());
        case 'PREPARE': return ProductionService.prepare(actor, key, productionIds(v.itemIds));
        case 'PROPOSE': return ProductionService.propose(actor, key, productionIds(v.itemIds), Array.isArray(v.checkIds) && v.checkIds.length === 0 ? [] : productionIds(v.checkIds, false), productionDate(v.startAt), v.id ? { id: id(), revision: rev() } : undefined);
        case 'APPROVE':
        case 'REJECT': return ProductionService.decide(actor, key, id(), rev(), v.action, textField(v.note, 'Lý do/quyết định', 1000));
        case 'DELETE_PLAN': return ProductionService.deletePlan(actor, key, id(), rev());
        case 'CANCEL_QUEUED': return ProductionService.cancelQueuedJob(actor, key, id(), textField(v.reason, 'Lý do hủy mẻ', 1000));
        case 'START':
        case 'FINISH':
        case 'QC_READY':
        case 'FAIL': {
            if (v.machineFailure !== undefined && typeof v.machineFailure !== 'boolean')
                throw new AppError('Tình trạng lỗi máy không hợp lệ.');
            return ProductionService.jobAction(actor, key, id(), v.action, v.machineFailure === true);
        }
        case 'QC': {
            if (!Array.isArray(v.results) || v.results.length > 100)
                throw new AppError('Kết quả QC không hợp lệ.');
            return ProductionService.inspect(actor, key, id(), v.results.map(x => { const r = productionRecord(x); return { supplyId: uuidField(r.supplyId), good: productionNumber(r.good, 'Số đạt'), failed: productionNumber(r.failed, 'Số hỏng') }; }));
        }
        case 'ASSIGN_JOB': {
            const step = v.step === 'PRINT' || v.step === 'QC' ? v.step : null;
            if (!step) throw new AppError('Công đoạn giao việc không hợp lệ.');
            const assigneeId = v.assigneeId === null || v.assigneeId === undefined || v.assigneeId === '' ? null : uuidField(v.assigneeId);
            const expectedVersion = productionNumber(v.expectedAssignmentVersion, 'Phiên bản phân công', 1);
            const reason = textField(v.reason, 'Ghi chú giao việc', 1000, false) || (assigneeId === null ? 'Quản trị viên nhận lại xử lý.' : 'Giao việc cho nhân viên.');
            return ProductionService.assignJob(actor, key, id(), step, assigneeId, expectedVersion, reason);
        }
        case 'ASSIGN_PACKING': {
            const assigneeId = v.assigneeId === null || v.assigneeId === undefined || v.assigneeId === '' ? null : uuidField(v.assigneeId);
            const expectedVersion = productionNumber(v.expectedAssignmentVersion, 'Phiên bản phân công', 1);
            const reason = textField(v.reason, 'Ghi chú giao việc', 1000, false) || (assigneeId === null ? 'Quản trị viên nhận lại xử lý.' : 'Giao việc đóng gói cho nhân viên.');
            return ProductionService.assignPacking(actor, key, id(), assigneeId, expectedVersion, reason);
        }
        case 'PACK':
        case 'READY': return ProductionService.pack(actor, key, id(), v.action === 'READY');
        default: throw new AppError('Thao tác sản xuất không được hỗ trợ.');
    }
}
