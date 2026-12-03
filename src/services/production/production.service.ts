// Xử lý kế hoạch sản xuất, mẻ in và đóng gói đơn hàng.
import type { ProductionDependencies, ProductionNotifications, ProductionWriter, ProductionActor } from './production.ports';
import type { RevisionInput, TechnicalCheckInput, Printer } from '../../contracts/production';
import { buildPlan, revisionProblems, checkProblems, eligible, canPack, hasEarlierUnfinishedOrder, materialStockKey } from '../../domain/production/planning';
import { AppError } from '../../lib/errors';
import { canDeleteProductionPlan } from '../../domain/production/plan-policy';
import { inPlanningScope } from '../../domain/production/order-scope';
import type { ProductionSnapshot } from '../../contracts/production';

// Kiểm tra quyền nhân viên trước mỗi thao tác.
function permit(actor: ProductionActor, roles: ProductionActor['role'][]) {
    if (!roles.includes(actor.role))
        throw new AppError('Vai trò hiện tại không có quyền thực hiện thao tác sản xuất này.', 403);
}

// Đổi các vấn đề kỹ thuật thành thông báo cho người vận hành.
function assertProblems(problems: string[]) {
    const labels: Record<string, string> = {
        COMPONENT_UNIT_UNCONFIRMED: 'Chưa xác nhận đơn vị/nhóm và số vật thể trong mỗi đơn vị.',
        PRINT_SPEC_INCOMPLETE: 'Thiếu công nghệ, vật liệu, màu in hoặc quy cách đục/trong.',
        PROFILE_INCOMPLETE: 'Cấu hình máy in chưa đủ quy cách và mã quy trình đã kiểm định.',
        PRINTER_TECHNOLOGY_MISMATCH: 'Máy in không phù hợp với công nghệ đã chọn.',
        BOM_EMPTY: 'Định mức linh kiện chưa có thành phần.',
        INVALID_BOM_QUANTITY: 'Số lượng linh kiện phải là số nguyên dương.'
    };
    if (problems.length)
        throw new AppError(problems.map(p => labels[p] ?? p).join(' · '), 409);
}

// Ghép kế hoạch, nguồn lực và trạng thái mẻ với dữ liệu xưởng.
export function createProductionService(d: ProductionDependencies) {
    // Kiểm tra các mặt hàng thuộc khoảng thời gian lập kế hoạch.
    function assertScope(snapshot: ProductionSnapshot, itemIds: string[]) {
        const since = d.planningSince?.();
        if (since && itemIds.some(id => !snapshot.items.some(item => item.id === id && inPlanningScope(item, since))))
            throw new AppError('Phương án có đơn ngoài thời gian áp dụng đã chọn. Hãy chọn lại các đơn gần đây.', 409);
    }
    // Lưu thao tác và kết quả cùng nhau; gửi lại cùng yêu cầu không làm thêm lần nữa.
    async function mutate(
        actor: ProductionActor,
        key: string,
        action: string,
        input: unknown,
        run: (w: ProductionWriter, notifications?: ProductionNotifications) => Promise<unknown>
    ) {
        return d.transaction(async (w, notifications) => {
            const requestHash = d.hash({ action, input });
            const replay = await w.replay(key);
            // Chỉ trả kết quả cũ khi đúng người gửi và nội dung.
            if (replay) {
                if (replay.actorId !== actor.id || replay.requestHash !== requestHash)
                    throw new AppError('Khóa thao tác đã dùng với nội dung hoặc người thực hiện khác.', 409);
                return replay.result;
            }
            const result = await run(w, notifications);
            await w.remember(key, actor.id, requestHash, result);
            return result;
        });
    }

    return {
        // Đọc dữ liệu bàn làm việc của xưởng.
        workspace: () => d.transaction(w => w.workspace()),

        // Tạo phiên bản nháp của cấu hình sản xuất (chỉ ADMIN ở bản phát hành này).
        saveRevision(actor: ProductionActor, key: string, input: RevisionInput) {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, 'REVISION_CREATE', input, async (w) => {
                const id = await w.saveRevision(input, actor.id);
                await w.audit('MANUFACTURING_DRAFT_CREATED', id, actor.id, { kind: input.kind, code: input.code });
                return { id };
            });
        },

        // Xác minh, công bố hoặc thu hồi một phiên bản (chỉ ADMIN ở bản phát hành này).
        revisionAction(actor: ProductionActor, key: string, id: string, action: 'VERIFY' | 'PUBLISH' | 'REVOKE') {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, action, { id }, async (w) => {
                const s = await w.snapshot();
                const r = s.revisions.find(x => x.id === id);
                if (!r)
                    throw new AppError('Không tìm thấy phiên bản dữ liệu.', 404);
                if (action !== 'REVOKE' && r.status !== 'DRAFT')
                    throw new AppError('Chỉ xử lý bản nháp; bản đã công bố không được sửa.', 409);
                if (action !== 'REVOKE')
                    assertProblems(revisionProblems(r, s));
                const autoVerify = action === 'PUBLISH' && !r.verifiedBy;
                await w.setRevision(id, action === 'PUBLISH' ? 'PUBLISHED' : action === 'REVOKE' ? 'REVOKED' : 'DRAFT', actor.id, action === 'VERIFY' || autoVerify);
                await w.audit(`MANUFACTURING_${action}`, id, actor.id, {});
                await w.event(action === 'PUBLISH' ? 'ManufacturingRevisionPublished' : 'ManufacturingRevisionChanged', id);
                return { id };
            });
        },

        // Lưu máy in và bảo vệ máy đang được giữ cho mẻ.
        savePrinter(actor: ProductionActor, key: string, input: Omit<Printer, 'id'>, id?: string) {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, 'PRINTER_SAVE', { input, id }, async (w) => {
                const s = await w.snapshot();
                if (id && s.holds.some(h => h.printerId === id) && s.printers.some(p => p.id === id && p.technology !== input.technology))
                    throw new AppError('Không đổi công nghệ của máy đang được giữ.', 409);
                const printerId = await w.savePrinter(input, actor.id, id);
                await w.audit('PRINTER_SAVED', printerId, actor.id, input);
                await w.event('MachineChanged', printerId);
                return { id: printerId };
            });
        },

        // Xác nhận số lượng tồn kho theo đúng đơn vị của mặt hàng (chỉ ADMIN ở bản phát hành này).
        inventory(actor: ProductionActor, key: string, stockKey: string, quantity: number, revision: number) {
            permit(actor, ['ADMIN']);
            if (!Number.isFinite(quantity) || quantity < 0 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.000001)
                throw new AppError('Lượng tồn không hợp lệ hoặc vượt quá ba chữ số thập phân.');
            if (!stockKey.startsWith('material:') && !Number.isInteger(quantity))
                throw new AppError('Tồn đơn vị/nhóm linh kiện phải là số nguyên.');
            return mutate(actor, key, 'INVENTORY_CONFIRM', { stockKey, quantity, revision }, async (w) => {
                const s = await w.snapshot();
                const valid = stockKey.startsWith('component:') ? s.revisions.some(r => r.id === stockKey.slice(10) && r.kind === 'COMPONENT' && r.status === 'PUBLISHED') :
                    stockKey.startsWith('finished:') ? s.revisions.some(r => r.kind === 'BOM' && r.status === 'PUBLISHED' && stockKey === `finished:${r.variantId}:${r.id}`) :
                        s.revisions.some(r => r.kind === 'PROFILE' && r.status === 'PUBLISHED' && stockKey === `material:${r.body.material}:${r.body.color}:${r.body.appearance}`);
                if (!valid)
                    throw new AppError('Mặt hàng tồn kho phải tham chiếu dữ liệu cấu hình đã công bố.');
                await w.inventory(stockKey, quantity, revision, actor.id);
                return { key: stockKey };
            });
        },

        // Kiểm tra và lưu kết quả xác nhận kỹ thuật (ADMIN hoặc AGENT tự tạo mẻ gom động hợp lệ qua core).
        saveCheck(actor: ProductionActor, key: string, input: TechnicalCheckInput) {
            permit(actor, ['ADMIN', 'AGENT']);
            return mutate(actor, key, 'CHECK_CREATE', input, async (w) => {
                assertProblems(checkProblems(input, await w.snapshot()));
                const id = await w.saveCheck(input, actor.id);
                await w.audit('BATCH_TECHNICALLY_CONFIRMED', id, actor.id, { code: input.code });
                return { id };
            });
        },

        // Thu hồi kết quả kiểm tra kỹ thuật cho mẻ.
        revokeCheck(actor: ProductionActor, key: string, id: string) {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, 'CHECK_REVOKE', { id }, async (w) => {
                await w.revokeCheck(id);
                await w.audit('BATCH_CHECK_REVOKED', id, actor.id, {});
                return { id };
            });
        },

        // Chốt yêu cầu của các mặt hàng đủ điều kiện lập kế hoạch.
        prepare(actor: ProductionActor, key: string, itemIds: string[]) {
            permit(actor, ['ADMIN', 'AGENT']);
            return mutate(actor, key, 'REQUIREMENTS_PREPARE', { itemIds }, async (w) => {
                const s = await w.snapshot();
                assertScope(s, itemIds);
                if (itemIds.some(id => !s.items.some(i => i.id === id && eligible(i))))
                    throw new AppError('Chỉ chuẩn bị mặt hàng trong danh mục khi đã đủ điều kiện.', 409);
                await w.pinRequirements(itemIds);
                return { itemIds };
            });
        },

        // Admin và Agent đều tạo được bản nháp; bước này chưa giữ máy hay trừ kho thật.
        propose(actor: ProductionActor, key: string, itemIds: string[], checkIds: string[], startAt: string, existing?: {
            id: string;
            revision: number;
        }, scheduleUnconfirmed = false) {
            permit(actor, ['ADMIN', 'AGENT']);
            return mutate(actor, key, 'PLAN_PROPOSE', { itemIds, checkIds, startAt, existing, scheduleUnconfirmed }, async (w, notifications) => {
                await w.pinRequirements(itemIds);
                const s = await w.snapshot();
                assertScope(s, itemIds);
                // Kiểm tra phiên bản cũ trước khi sửa phương án.
                if (existing) {
                    const old = await w.plan(existing.id);
                    if (!old || old.revision !== existing.revision || ['APPROVED', 'SUPERSEDED'].includes(old.status))
                        throw new AppError('Phiên bản kế hoạch này không thể sửa; hãy tạo phương án điều chỉnh.', 409);
                }

                // Tính lại bằng dữ liệu của hệ thống, không tin toàn bộ nội dung AI đề xuất.
                const body = buildPlan(s, itemIds, checkIds, startAt);
                const id = await w.savePlan(body, d.hash(s), actor.id, existing?.id, existing?.revision);
                await w.audit('PLAN_PROPOSED', id, actor.id, { blockers: body.blockers, proposedBy: actor.role });
                await notifications?.planProposed({
                    planId: id,
                    revision: (existing?.revision ?? 0) + 1,
                    status: body.blockers.length ? 'WAITING_DATA' : 'PENDING_APPROVAL',
                    orderCount: new Set(s.items.filter(item => body.itemIds.includes(item.id)).map(item => item.orderId)).size,
                    batchCount: body.jobs.length,
                    blockerCount: body.blockers.length,
                });
                return { id };
            });
        },

        // Kiểm tra điều kiện xóa kế hoạch rồi ghi lại lý do xử lý.
        deletePlan(actor: ProductionActor, key: string, id: string, revision: number) {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, 'PLAN_DELETE', { id, revision }, async (w) => {
                const plan = await w.plan(id);
                if (!plan) throw new AppError('Không tìm thấy kế hoạch.', 404);
                if (plan.revision !== revision) throw new AppError('Kế hoạch đã có phiên bản mới. Hãy tải lại.', 409);
                if (!canDeleteProductionPlan(plan.status))
                    throw new AppError('Chỉ xóa kế hoạch chưa được duyệt; kế hoạch đã phân công phải giữ lịch sử sản xuất.', 409);
                await w.deletePlan(id, revision, actor.id);
                await w.audit('PLAN_DELETED', id, actor.id, { revision, status: plan.status });
                return { id, explanation: 'Đã xóa kế hoạch khỏi danh sách.' };
            });
        },

        // Chỉ Admin được duyệt. Kiểm tra lại dữ liệu rồi mới giữ nguồn lực và tạo mẻ.
        decide(
            actor: ProductionActor,
            key: string,
            id: string,
            revision: number,
            decision: 'APPROVE' | 'REJECT',
            note: string
        ) {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, 'PLAN_DECIDE', { id, revision, decision, note }, async (w) => {
                const plan = await w.plan(id);
                if (!plan)
                    throw new AppError('Không tìm thấy kế hoạch.', 404);
                if (plan.revision !== revision)
                    throw new AppError('Kế hoạch đã có phiên bản mới. Hãy tải lại.', 409);
                if (!['WAITING_DATA', 'PENDING_APPROVAL'].includes(plan.status))
                    throw new AppError('Kế hoạch đã được quyết định hoặc cần tính lại.', 409);
                if (decision === 'REJECT') {
                    await w.decidePlan(id, 'REJECTED', actor.id, note);
                    await w.audit('PLAN_REJECTED', id, actor.id, { note });
                    return { id, status: 'REJECTED' };
                }
                if (plan.body.blockers.length || plan.status !== 'PENDING_APPROVAL')
                    throw new AppError('Kế hoạch đang chờ dữ liệu, chưa được duyệt.', 409);
                const s = await w.snapshot();
                assertScope(s, plan.body.itemIds);
                // Tồn kho hoặc lịch máy có thể đổi từ lúc lập nháp, nên phải tính lại nếu dữ liệu đã đổi.
                if (d.hash(s) !== plan.snapshotHash) {
                    await w.decidePlan(id, 'STALE', actor.id, 'Dữ liệu xưởng đã thay đổi.');
                    await w.audit('PLAN_STALE', id, actor.id, {});
                    return { id, status: 'STALE' };
                }
                if (plan.body.jobs.some(job => !job.resourceSchedule))
                    throw new AppError('Phương án cũ chưa có lịch nguồn lực. Hãy tính lại trước khi duyệt.', 409);

                // Các thay đổi khi duyệt được lưu trong cùng một giao dịch.
                await w.applyPlan(plan, actor.id);
                await w.decidePlan(id, 'APPROVED', actor.id, note);
                await w.audit('PLAN_APPROVED', id, actor.id, { revision });
                await w.event('PlanApproved', id);
                return { id, status: 'APPROVED' };
            });
        },

        // Giao việc chạy máy hoặc QC trên một mẻ in catalogue (tùy chọn, chỉ ADMIN, không ảnh hưởng công đoạn còn lại).
        assignJob(
            actor: ProductionActor,
            key: string,
            id: string,
            step: 'PRINT' | 'QC',
            assigneeId: string | null,
            expectedAssignmentVersion: number,
            reason: string
        ) {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, 'JOB_ASSIGN', { id, step, assigneeId, expectedAssignmentVersion, reason }, async (w) => {
                const s = await w.snapshot();
                const job = s.jobs.find(j => j.id === id);
                if (!job)
                    throw new AppError('Không tìm thấy mẻ in.', 404);
                const allowedStatuses = step === 'PRINT' ? ['QUEUED', 'PRINTING', 'POST_PROCESSING'] : ['QUEUED', 'PRINTING', 'POST_PROCESSING', 'QC_PENDING'];
                if (!allowedStatuses.includes(job.status))
                    throw new AppError('Chỉ giao hoặc đổi người cho công đoạn chưa kết thúc.', 409);
                if (job.assignmentVersion !== undefined && job.assignmentVersion !== expectedAssignmentVersion)
                    throw new AppError('Phân công vừa thay đổi trên máy khác; vui lòng tải lại.', 409);
                if (assigneeId !== null && w.isActiveWorkshopOperator && !await w.isActiveWorkshopOperator(assigneeId))
                    throw new AppError('Nhân sự được chọn không có vai trò nhân viên vận hành xưởng đang hoạt động.', 409);
                const previous = step === 'PRINT' ? (job.assignedOperatorId ?? null) : (job.assignedQcId ?? null);
                const assignmentVersion = await w.assignJob!(id, step, assigneeId, expectedAssignmentVersion);
                const auditAction = assigneeId === null ? 'WORK_TAKEN_OVER' : previous ? 'WORK_REASSIGNED' : 'WORK_ASSIGNED';
                await w.audit(auditAction, id, actor.id, { targetType: 'CATALOG_JOB', step, from: previous, to: assigneeId, reason });
                return { id, assignmentVersion };
            });
        },

        // Giao việc đóng gói cho một dòng sản phẩm catalogue (IN_STOCK hoặc MADE_TO_ORDER).
        assignPacking(
            actor: ProductionActor,
            key: string,
            itemId: string,
            assigneeId: string | null,
            expectedAssignmentVersion: number,
            reason: string
        ) {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, 'PACKING_ASSIGN', { itemId, assigneeId, expectedAssignmentVersion, reason }, async (w) => {
                const s = await w.snapshot();
                const item = s.items.find(i => i.id === itemId);
                if (!item)
                    throw new AppError('Không tìm thấy dòng sản phẩm cần đóng gói.', 404);
                if (item.dispatchReadyAt)
                    throw new AppError('Dòng sản phẩm đã hoàn tất đóng gói; không thể đổi phân công.', 409);
                if (!item.stockReserved && !item.groupId)
                    throw new AppError('Dòng sản phẩm đặt in cần duyệt kế hoạch trước khi giao đóng gói.', 409);
                if (item.assignmentVersion !== undefined && item.assignmentVersion !== expectedAssignmentVersion)
                    throw new AppError('Phân công vừa thay đổi trên máy khác; vui lòng tải lại.', 409);
                if (assigneeId !== null && w.isActiveWorkshopOperator && !await w.isActiveWorkshopOperator(assigneeId))
                    throw new AppError('Nhân sự được chọn không có vai trò nhân viên vận hành xưởng đang hoạt động.', 409);
                const previous = item.assignedPackerId ?? null;
                const assignmentVersion = await w.assignPacking!(itemId, assigneeId, expectedAssignmentVersion);
                const auditAction = assigneeId === null ? 'WORK_TAKEN_OVER' : previous ? 'WORK_REASSIGNED' : 'WORK_ASSIGNED';
                await w.audit(auditAction, itemId, actor.id, { targetType: 'CATALOG_PACKING', step: 'PACK', from: previous, to: assigneeId, reason });
                return { itemId, assignmentVersion };
            });
        },

        // Chuyển bước mẻ in theo trạng thái và phân công công đoạn chạy máy.
        jobAction(
            actor: ProductionActor,
            key: string,
            id: string,
            action: 'START' | 'FINISH' | 'QC_READY' | 'FAIL',
            machineFailure = false
        ) {
            permit(actor, ['ADMIN', 'WORKSHOP_OPERATOR']);
            return mutate(actor, key, `JOB_${action}`, { id, machineFailure }, async (w) => {
                const s = await w.snapshot();
                const job = s.jobs.find(j => j.id === id);
                if (actor.role === 'WORKSHOP_OPERATOR' && (!job || job.assignedOperatorId !== actor.id))
                    throw new AppError('Công việc này không còn thuộc danh sách việc được giao cho bạn.', 403);
                if (!job)
                    throw new AppError('Không tìm thấy mẻ in.', 404);
                const expected = { START: 'QUEUED', FINISH: 'PRINTING', QC_READY: 'POST_PROCESSING', FAIL: 'PRINTING' }[action];
                if (job.status !== expected)
                    throw new AppError('Mẻ in không ở bước phù hợp.', 409);
                if (action === 'START') {
                    const hold = s.holds.find(h => h.id === job.holdId);
                    const printer = s.printers.find(p => p.id === job.printerId);
                    if (!hold || printer?.status !== 'AVAILABLE' || s.jobs.some(j => j.printerId === job.printerId && j.status === 'PRINTING'))
                        throw new AppError('Máy chưa sẵn sàng hoặc đang chạy mẻ khác.', 409);
                    const now = Date.parse(d.now());
                    if (s.jobs.some(j => j.id !== id && j.printerId === job.printerId && j.actualFinishAt && (j.check.plateReleaseMinutes ?? 0) > 0 &&
                        Date.parse(j.actualFinishAt) + j.check.plateReleaseMinutes! * 60000 > now))
                        throw new AppError('Bàn in chưa hết thời gian xử lý sau mẻ trước.', 409);
                    // Cho phép bắt đầu in sớm hơn giờ dự kiến khi máy đã rảnh; hệ thống tự ghi actualStartAt.
                    if (!s.checks.some(c => c.id === job.check.id && !c.revoked))
                        throw new AppError('Xác nhận kỹ thuật đã bị thu hồi.', 409);
                    assertProblems(checkProblems(job.check, s));
                    if (job.supplies.some(a => !s.items.some(i => i.id === a.itemId && eligible(i))))
                        throw new AppError('Đơn không còn đủ điều kiện sản xuất.', 409);
                }
                await w.jobAction(job, action, actor.id, machineFailure);
                const assignedUserId = job.assignedOperatorId ?? null;
                const ownerTakeover = actor.role === 'ADMIN' && !!assignedUserId && assignedUserId !== actor.id;
                await w.audit(`JOB_${action}`, id, actor.id, { machineFailure, assignedUserId, ownerTakeover });
                await w.event(`Job${action}`, id);
                return { id };
            });
        },

        // Ghi số lượng đạt và lỗi của từng phần trong mẻ (ADMIN hoặc nhân viên được giao QC).
        inspect(actor: ProductionActor, key: string, id: string, results: {
            supplyId: string;
            good: number;
            failed: number;
        }[]) {
            permit(actor, ['ADMIN', 'WORKSHOP_OPERATOR']);
            return mutate(actor, key, 'QC_RECORD', { id, results }, async (w) => {
                const s = await w.snapshot();
                const job = s.jobs.find(j => j.id === id);
                if (actor.role === 'WORKSHOP_OPERATOR' && (!job || job.assignedQcId !== actor.id))
                    throw new AppError('Bước kiểm tra chất lượng này không còn thuộc danh sách việc được giao cho bạn.', 403);
                if (!job)
                    throw new AppError('Không tìm thấy mẻ in.', 404);
                if (job.status !== 'QC_PENDING' || results.length !== job.supplies.length || new Set(results.map(r => r.supplyId)).size !== results.length || results.some(r => !Number.isInteger(r.good) || !Number.isInteger(r.failed) || r.good < 0 || r.failed < 0 || !job.supplies.some(a => a.id === r.supplyId && r.good + r.failed === a.quantity)))
                    throw new AppError('Phải ghi đủ số lượng đạt/lỗi cho từng phần phân bổ, không vượt số lượng.', 409);
                await w.inspect(job, results, actor.id);
                const assignedUserId = job.assignedQcId ?? null;
                const ownerTakeover = actor.role === 'ADMIN' && !!assignedUserId && assignedUserId !== actor.id;
                await w.audit('QC_RECORDED', id, actor.id, { results, assignedUserId, ownerTakeover });
                await w.event('QualityChanged', id);
                return { id };
            });
        },

        // Hủy mẻ đang chờ và giải phóng tài nguyên đã giữ (chỉ ADMIN).
        cancelQueuedJob(actor: ProductionActor, key: string, id: string, reason: string) {
            permit(actor, ['ADMIN']);
            return mutate(actor, key, 'JOB_CANCELLED', { id, reason }, async (w) => {
                const s = await w.snapshot();
                const job = s.jobs.find(j => j.id === id);
                if (!job) throw new AppError('Không tìm thấy mẻ in.', 404);
                if (job.status !== 'QUEUED' || job.actualStartAt) throw new AppError('Chỉ hủy mẻ chưa bắt đầu.', 409);
                const profile = s.revisions.find(r => r.id === job.check.profileRevisionId);
                if (profile?.kind !== 'PROFILE') throw new AppError('Thiếu cấu hình đã dùng để giữ vật liệu.', 409);
                await w.cancelQueuedJob(id, job.holdId, materialStockKey(profile.body), job.check.materialQuantity);
                await w.audit('JOB_CANCELLED', id, actor.id, { reason });
                await w.event('JobCancelled', id);
                return { id };
            });
        },

        // Kiểm tra đủ hàng trước khi chuyển sang đóng gói (ADMIN hoặc nhân viên được giao đóng gói).
        pack(actor: ProductionActor, key: string, itemId: string, ready: boolean) {
            permit(actor, ['ADMIN', 'WORKSHOP_OPERATOR']);
            return mutate(actor, key, ready ? 'PACKING_COMPLETED' : 'PACKING_TRANSFER', { itemId }, async (w) => {
                const s = await w.snapshot();
                const item = s.items.find(i => i.id === itemId);
                if (actor.role === 'WORKSHOP_OPERATOR' && (!item || item.assignedPackerId !== actor.id))
                    throw new AppError('Công việc đóng gói này không còn thuộc danh sách việc được giao cho bạn.', 403);
                if (!item)
                    throw new AppError('Không tìm thấy dòng sản xuất.', 404);
                if (ready ? !item.packedAt : !!item.packedAt)
                    throw new AppError('Dòng sản xuất không ở bước bàn giao phù hợp.', 409);
                if (hasEarlierUnfinishedOrder(s, item, d.planningSince?.()))
                    throw new AppError('Đang chờ hoàn tất đơn đặt trước rồi mới đóng gói đơn này.', 409);
                if (!canPack(s, item) || s.jobs.some(j => j.supplies.some(a => a.itemId === itemId) && !['COMPLETED', 'FAILED', 'CANCELLED'].includes(j.status)))
                    throw new AppError('Chưa đủ linh kiện đạt kiểm tra chất lượng, phụ kiện hoặc còn công việc đang mở.', 409);
                await w.pack(itemId, ready, actor.id);
                const assignedUserId = item.assignedPackerId ?? null;
                const ownerTakeover = actor.role === 'ADMIN' && !!assignedUserId && assignedUserId !== actor.id;
                await w.audit(ready ? 'PACKING_COMPLETED' : 'PACKING_TRANSFERRED', item.id, actor.id, { assignedUserId, ownerTakeover });
                await w.event('PackingChanged', item.id);
                return { itemId };
            });
        },
    };
}
