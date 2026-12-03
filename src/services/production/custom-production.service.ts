// Xử lý mẻ in riêng theo yêu cầu đã chốt của khách.
import type { CustomProductionDependencies, CustomProductionWriter } from './custom-production.ports';
import type { CustomBatchInput } from '../../contracts/custom-production';
import { materialStockKey } from '../../domain/production/planning';
import { AppError } from '../../lib/errors';
type Actor = {
    id: string;
    role: string;
};
// Kiểm tra vai trò được phép thao tác với mẻ.
const permit = (a: Actor, roles: string[]) => {
    if (!roles.includes(a.role))
        throw new AppError('Không có quyền thực hiện bước in theo yêu cầu này.', 403);
};
// Ghép các bước từ duyệt mẻ đến đóng gói hàng in riêng.
export function createCustomProduction(d: CustomProductionDependencies) {
    // Ghi nhớ kết quả để gửi lại cùng thao tác mà không làm hai lần.
    const mutate = (a: Actor, key: string, input: unknown, run: (w: CustomProductionWriter) => Promise<unknown>) => d.transaction(async (w) => {
        const hash = d.hash(input), prior = await w.replay(key);
        if (prior) {
            if (prior.actorId !== a.id || prior.hash !== hash)
                throw new AppError('Khóa thao tác đã dùng với nội dung khác.', 409);
            return prior.result;
        }
        const result = await run(w);
        await w.remember(key, a.id, hash, result);
        return result;
    });
    return {
        // Đọc dữ liệu mẻ theo vai trò người xem (ADMIN và WORKSHOP_OPERATOR xem toàn bộ mẻ custom để vận hành).
        view: (a: Actor) => d.transaction(async (w) => {
            permit(a, ['WORKSHOP_OPERATOR', 'ADMIN']);
            return w.view();
        }),
        // Kiểm tra đơn, tệp, máy và vật liệu trước khi duyệt mẻ (chỉ ADMIN duyệt tạo mẻ in theo tệp).
        approve(a: Actor, key: string, input: CustomBatchInput) {
            permit(a, ['ADMIN']);
            if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 100 || !Number.isInteger(input.durationMinutes) || input.durationMinutes < 1 || !Number.isFinite(input.materialQuantity) || input.materialQuantity <= 0 || !Number.isFinite(Date.parse(input.startAt)))
                throw new AppError('Thông số mẻ in theo yêu cầu không hợp lệ.');
            return mutate(a, key, { action: 'APPROVE_CUSTOM_BATCH', input }, async (w) => {
                const v = await w.view(), s = await w.resources();
                const item = v.items.find(i => i.id === input.itemId);
                if (!item)
                    throw new AppError('Không tìm thấy dòng đơn in theo yêu cầu.', 404);
                if (item.paymentStatus !== 'PAID' || !['CONFIRMED', 'IN_PRODUCTION'].includes(item.orderStatus) || item.packedAt || !item.fileReady)
                    throw new AppError('Đơn hoặc tệp chưa đủ điều kiện để tạo công việc.', 409);
                const batches = v.batches.filter(b => b.itemId === item.id);
                const covered = batches.reduce((n, b) => n + (['FAILED', 'COMPLETED', 'CANCELLED'].includes(b.status) ? b.good : b.quantity), 0);
                // Trừ phần đã có mẻ để tránh in vượt số lượng đặt.
                if (input.quantity > item.quantity - covered)
                    throw new AppError('Vượt số lượng còn thiếu; không tạo trùng lượng đang thực hiện hoặc đã đạt kiểm tra chất lượng.', 409);
                const profile = s.revisions.find(r => r.id === input.profileId && r.kind === 'PROFILE' && r.status === 'PUBLISHED');
                if (!profile || profile.kind !== 'PROFILE' || profile.body.technology !== item.technology)
                    throw new AppError('Cấu hình máy in chưa được công bố hoặc không khớp công nghệ in (FDM/SLA) đã chốt.', 409);
                if (s.printers.find(p => p.id === profile.printerId)?.status !== 'AVAILABLE')
                    throw new AppError('Máy chưa được xác nhận sẵn sàng.', 409);
                const stock = s.inventory.find(i => i.key === materialStockKey(profile.body));
                if (!stock || stock.available < input.materialQuantity)
                    throw new AppError('Tồn vật liệu chưa xác nhận hoặc không đủ cho cả mẻ.', 409);
                if (!input.confirmed)
                    throw new AppError('Cần xác nhận cách xếp bàn in, giá đỡ và vật tư cho cả mẻ.', 409);
                const id = await w.approve(input, a.id);
                await w.audit('CUSTOM_BATCH_APPROVED', id, a.id, { quantity: input.quantity, evidenceCode: input.evidenceCode });
                return { id };
            });
        },
        // Giao hoặc nhận lại bước chạy máy / QC cho một mẻ in theo tệp (chỉ ADMIN).
        assignBatch(a: Actor, key: string, id: string, step: 'PRINT' | 'QC', assigneeId: string | null, expectedAssignmentVersion: number, reason: string) {
            permit(a, ['ADMIN']);
            return mutate(a, key, { action: 'CUSTOM_ASSIGN_BATCH', id, step, assigneeId, expectedAssignmentVersion, reason }, async (w) => {
                const v = await w.view();
                const b = v.batches.find(x => x.id === id);
                if (!b)
                    throw new AppError('Không tìm thấy mẻ in theo yêu cầu.', 404);
                const allowedStatuses = step === 'PRINT' ? ['QUEUED', 'PRINTING', 'POST_PROCESSING'] : ['QUEUED', 'PRINTING', 'POST_PROCESSING', 'QC_PENDING'];
                if (!allowedStatuses.includes(b.status))
                    throw new AppError('Chỉ giao hoặc đổi người cho công đoạn chưa kết thúc.', 409);
                if (b.assignmentVersion !== undefined && b.assignmentVersion !== expectedAssignmentVersion)
                    throw new AppError('Phân công vừa thay đổi trên máy khác; vui lòng tải lại.', 409);
                if (assigneeId !== null && w.isActiveWorkshopOperator && !await w.isActiveWorkshopOperator(assigneeId))
                    throw new AppError('Nhân sự được chọn không có vai trò nhân viên vận hành xưởng đang hoạt động.', 409);
                const previous = step === 'PRINT' ? (b.assignedOperatorId ?? null) : (b.assignedQcId ?? null);
                const assignmentVersion = await w.assignBatch!(id, step, assigneeId, expectedAssignmentVersion);
                const auditAction = assigneeId === null ? 'WORK_TAKEN_OVER' : previous ? 'WORK_REASSIGNED' : 'WORK_ASSIGNED';
                await w.audit(auditAction, id, a.id, { targetType: 'CUSTOM_BATCH', step, from: previous, to: assigneeId, reason });
                return { id, assignmentVersion };
            });
        },
        // Giao hoặc nhận lại bước đóng gói cho một dòng đơn in theo tệp (chỉ ADMIN).
        assignPacking(a: Actor, key: string, itemId: string, assigneeId: string | null, expectedAssignmentVersion: number, reason: string) {
            permit(a, ['ADMIN']);
            return mutate(a, key, { action: 'CUSTOM_ASSIGN_PACKING', itemId, assigneeId, expectedAssignmentVersion, reason }, async (w) => {
                const v = await w.view();
                const item = v.items.find(i => i.id === itemId);
                if (!item)
                    throw new AppError('Không tìm thấy sản phẩm in theo yêu cầu.', 404);
                if (item.readyAt)
                    throw new AppError('Sản phẩm đã hoàn tất đóng gói; không thể đổi phân công.', 409);
                if (item.assignmentVersion !== undefined && item.assignmentVersion !== expectedAssignmentVersion)
                    throw new AppError('Phân công vừa thay đổi trên máy khác; vui lòng tải lại.', 409);
                if (assigneeId !== null && w.isActiveWorkshopOperator && !await w.isActiveWorkshopOperator(assigneeId))
                    throw new AppError('Nhân sự được chọn không có vai trò nhân viên vận hành xưởng đang hoạt động.', 409);
                const previous = item.assignedPackerId ?? null;
                const assignmentVersion = await w.assignPacking!(itemId, assigneeId, expectedAssignmentVersion);
                const auditAction = assigneeId === null ? 'WORK_TAKEN_OVER' : previous ? 'WORK_REASSIGNED' : 'WORK_ASSIGNED';
                await w.audit(auditAction, itemId, a.id, { targetType: 'CUSTOM_PACKING', step: 'PACK', from: previous, to: assigneeId, reason });
                return { id: itemId, assignmentVersion };
            });
        },
        // Kiểm tra trạng thái mẻ và phân công chạy máy trước khi cho chuyển bước.
        step(a: Actor, key: string, id: string, action: 'START' | 'FINISH' | 'QC_READY' | 'FAIL') {
            permit(a, ['WORKSHOP_OPERATOR', 'ADMIN']);
            return mutate(a, key, { action: `CUSTOM_${action}`, id }, async (w) => {
                const v = await w.view();
                const b = v.batches.find(b => b.id === id);
                if (a.role === 'WORKSHOP_OPERATOR' && (!b || b.assignedOperatorId !== a.id))
                    throw new AppError('Công việc này không còn thuộc danh sách việc được giao cho bạn.', 403);
                if (!b)
                    throw new AppError('Không tìm thấy mẻ in theo yêu cầu.', 404);
                if (b.status !== ({ START: 'QUEUED', FINISH: 'PRINTING', QC_READY: 'POST_PROCESSING', FAIL: 'PRINTING' }[action]))
                    throw new AppError('Mẻ in không ở bước xử lý phù hợp.', 409);
                // Đối chiếu lại máy và tệp ngay lúc bắt đầu in.
                if (action === 'START') {
                    const item = v.items.find(i => i.id === b.itemId), s = await w.resources();
                    if (!item || item.paymentStatus !== 'PAID' || !item.fileReady || !['CONFIRMED', 'IN_PRODUCTION'].includes(item.orderStatus))
                        throw new AppError('Đơn hoặc tệp không còn đủ điều kiện.', 409);
                    // Cho phép bấm bắt đầu in sớm khi máy và cấu hình đều sẵn sàng.
                    if (s.printers.find(p => p.id === b.printerId)?.status !== 'AVAILABLE' || !s.revisions.some(r => r.id === b.profileId && r.status === 'PUBLISHED'))
                        throw new AppError('Máy in hoặc cấu hình chưa sẵn sàng hay đã bị thu hồi.', 409);
                }
                await w.step(b, action, a.id);
                const assignedUserId = b.assignedOperatorId ?? null;
                const ownerTakeover = a.role === 'ADMIN' && !!assignedUserId && assignedUserId !== a.id;
                await w.audit(`CUSTOM_${action}`, id, a.id, { assignedUserId, ownerTakeover });
                return { id };
            });
        },
        // Ghi nhận số bản đạt và lỗi sau khi kiểm tra chất lượng (ADMIN hoặc nhân viên được giao QC).
        qc(a: Actor, key: string, id: string, good: number, failed: number) {
            permit(a, ['WORKSHOP_OPERATOR', 'ADMIN']);
            return mutate(a, key, { action: 'CUSTOM_QC', id, good, failed }, async (w) => {
                const b = (await w.view()).batches.find(b => b.id === id);
                if (a.role === 'WORKSHOP_OPERATOR' && (!b || b.assignedQcId !== a.id))
                    throw new AppError('Bước kiểm tra chất lượng này không còn thuộc danh sách việc được giao cho bạn.', 403);
                if (!b)
                    throw new AppError('Không tìm thấy mẻ.', 404);
                if (b.status !== 'QC_PENDING' || !Number.isInteger(good) || !Number.isInteger(failed) || good < 0 || failed < 0 || good + failed !== b.quantity)
                    throw new AppError('Phải ghi đủ số lượng đạt/lỗi của cả mẻ.', 409);
                await w.qc(b, good, failed, a.id);
                const assignedUserId = b.assignedQcId ?? null;
                const ownerTakeover = a.role === 'ADMIN' && !!assignedUserId && assignedUserId !== a.id;
                await w.audit('CUSTOM_QC_RECORDED', id, a.id, { good, failed, assignedUserId, ownerTakeover });
                return { id };
            });
        },
        // Hủy mẻ chưa chạy và trả lại vật liệu đã giữ (chỉ ADMIN).
        cancelQueuedBatch(a: Actor, key: string, id: string, reason: string) {
            permit(a, ['ADMIN']);
            return mutate(a, key, { action: 'CUSTOM_CANCEL_QUEUED', id, reason }, async (w) => {
                const batch = (await w.view()).batches.find(b => b.id === id);
                if (!batch) throw new AppError('Không tìm thấy mẻ in theo yêu cầu.', 404);
                if (batch.status !== 'QUEUED' || batch.actualStartAt) throw new AppError('Chỉ hủy mẻ chưa bắt đầu.', 409);
                const profile = (await w.resources()).revisions.find(r => r.id === batch.profileId);
                if (profile?.kind !== 'PROFILE') throw new AppError('Thiếu cấu hình đã dùng để giữ vật liệu.', 409);
                await w.cancelQueuedBatch(batch, materialStockKey(profile.body));
                await w.audit('CUSTOM_BATCH_CANCELLED', id, a.id, { reason });
                return { id };
            });
        },
        // Kiểm tra đủ số bản đạt trước khi đóng gói hoặc bàn giao (ADMIN hoặc nhân viên được giao đóng gói).
        pack(a: Actor, key: string, id: string, ready: boolean) {
            permit(a, ['WORKSHOP_OPERATOR', 'ADMIN']);
            return mutate(a, key, { action: ready ? 'CUSTOM_READY' : 'CUSTOM_PACK', id }, async (w) => {
                const v = await w.view();
                const item = v.items.find(i => i.id === id);
                if (a.role === 'WORKSHOP_OPERATOR' && (!item || item.assignedPackerId !== a.id))
                    throw new AppError('Công việc đóng gói này không còn thuộc danh sách việc được giao cho bạn.', 403);
                if (!item)
                    throw new AppError('Không tìm thấy sản phẩm in theo yêu cầu.', 404);
                const batches = v.batches.filter(b => b.itemId === id);
                if (item.paymentStatus !== 'PAID' || !['CONFIRMED', 'IN_PRODUCTION'].includes(item.orderStatus) || batches.reduce((n, b) => n + b.good, 0) !== item.quantity || batches.some(b => !['FAILED', 'COMPLETED', 'CANCELLED'].includes(b.status)))
                    throw new AppError('Chưa đủ số lượng đạt kiểm tra chất lượng hoặc vẫn còn mẻ đang mở.', 409);
                if (ready ? !item.packedAt : !!item.packedAt)
                    throw new AppError('Không ở bước bàn giao/đóng gói phù hợp.', 409);
                await w.pack(id, ready, a.id);
                const assignedUserId = item.assignedPackerId ?? null;
                const ownerTakeover = a.role === 'ADMIN' && !!assignedUserId && assignedUserId !== a.id;
                await w.audit(ready ? 'CUSTOM_PACKING_COMPLETED' : 'CUSTOM_PACKING_TRANSFERRED', id, a.id, { assignedUserId, ownerTakeover });
                return { id };
            });
        },
    };
}
