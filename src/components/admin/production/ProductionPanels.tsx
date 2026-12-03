'use client';
// Thẻ hiển thị kế hoạch sản xuất (PlanCard), mẻ in (JobCard) và hộp thoại hủy mẻ QUEUED.
import Link from 'next/link';
import { BatchSchedule } from './BatchSchedule';
import { useState } from 'react';
import type { ProductionWorkspace, ProductionPlan, ProductionJob } from '../../../contracts/production';
import { BUTTON, INPUT, Field, type Command } from './ProductionForms';
import { StatusBadge } from '../ui';
import { ModalDialog } from '../../common/ModalDialog';
import { canDeleteProductionPlan } from '../../../domain/production/plan-policy';
import { shortOrderNumber } from '../../../lib/format';
import { formatDuration, orderAdminHref } from './production-plan-helpers';
export const STATUS: Record<string, string> = { WAITING_DATA: 'Chờ bổ sung dữ liệu', PENDING_APPROVAL: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Đã từ chối', STALE: 'Cần tính lại', SUPERSEDED: 'Đã thay thế', QUEUED: 'Đang chờ', PRINTING: 'Đang in', POST_PROCESSING: 'Đang hoàn thiện sau in', QC_PENDING: 'Chờ kiểm tra chất lượng', COMPLETED: 'Đạt kiểm tra chất lượng', FAILED: 'Sản phẩm lỗi', CANCELLED: 'Đã hủy' };
function statusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'accent' {
    if (status === 'APPROVED' || status === 'COMPLETED') return 'success';
    if (status === 'REJECTED' || status === 'FAILED' || status === 'CANCELLED') return 'danger';
    if (status === 'WAITING_DATA' || status === 'PENDING_APPROVAL' || status === 'STALE' || status === 'QC_PENDING') return 'warning';
    if (status === 'QUEUED' || status === 'PRINTING' || status === 'POST_PROCESSING') return 'accent';
    return 'neutral';
}
const date = (v: string) => new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export function blockerLabel(code: string, data: ProductionWorkspace) {
    const [kind, ...detail] = code.split(':');
    const text: Record<string, string> = { BOM_NOT_PUBLISHED: 'Định mức linh kiện chưa được xác nhận và công bố', COMPONENT_NOT_PUBLISHED: 'Linh kiện chưa được công bố hoặc đã thu hồi', INVENTORY_UNKNOWN: 'Tồn kho chưa được kiểm tra', ACCESSORY_WAITING: 'Chờ phụ kiện hoặc công đoạn hoàn thiện', TECHNICAL_CHECK_REQUIRED: 'Số lượng còn lại cần được kiểm tra kỹ thuật', CHECK_QUANTITY_MISMATCH: 'Số lượng mẻ in không khớp nhu cầu còn lại', MACHINE_WAITING: 'Máy in không khả dụng hoặc được giữ cho nhóm khác', MATERIAL_SHORTAGE: 'Không đủ vật liệu đã xác nhận', SCHEDULE_CONFLICT: 'Lịch máy in bị trùng', ORDER_INELIGIBLE: 'Đơn không còn đủ điều kiện', GROUP_CONFLICT: 'Các mặt hàng thuộc nhóm máy in được giữ chỗ khác nhau', PROFILE_NOT_PUBLISHED: 'Cấu hình máy in chưa được công bố', PROFILE_INCOMPATIBLE: 'Cấu hình máy in không phù hợp với mẻ', CHECK_UNAVAILABLE: 'Xác nhận mẻ in không còn hiệu lực', NO_UNCOVERED_DEMAND: 'Không còn nhu cầu cần phân công', RESOURCE_SCHEDULE_UNKNOWN: 'Mẻ đang mở chưa có lịch nguồn lực; cần đối chiếu trước khi lập mới', ACTIVE_JOB_OVERRUN: 'Mẻ đang làm quá lịch dự kiến; cần cập nhật và tính lại' };
    const pretty = detail.map(v => data.revisions.find(r => r.id === v)?.code ?? data.printers.find(p => p.id === v)?.code ?? data.variants.find(p => p.id === v)?.sku ?? ({ finished: 'sản phẩm hoàn thiện', component: 'linh kiện', material: 'vật liệu' } as Record<string, string>)[v] ?? v).join(' · ');
    return `${text[kind] ?? 'Vướng mắc chưa được phân loại'}${pretty ? ` · ${pretty}` : ''}`;
}
export function PlanCard({ plan, data, send, busy, canApprove, canDecide = canApprove, canDelete = false, actionError = '', onEdit }: {
    plan: ProductionPlan;
    data: ProductionWorkspace;
    send: Command;
    busy: boolean;
    canApprove: boolean;
    canDecide?: boolean;
    canDelete?: boolean;
    actionError?: string;
    onEdit?: () => void;
}) {
    const [note, setNote] = useState('');
    const decisionNote = plan.decisionNote === 'Được thay bằng revision nháp mới.'
        ? 'Được thay bằng phiên bản nháp mới.'
        : plan.decisionNote;
    return <article className="space-y-4 border-t border-[#27313C] py-6"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">Kế hoạch {plan.id.slice(0, 8)} · r{plan.revision}</h3><StatusBadge tone={statusTone(plan.status)}>{STATUS[plan.status] ?? 'Trạng thái khác'}</StatusBadge></div><p className="text-sm text-[#A5ADB8]">{plan.body.itemIds.length} mặt hàng · {plan.body.jobs.length} mẻ in · {plan.body.stocks.reduce((n, x) => n + x.quantity, 0)} đơn vị lấy từ tồn kho</p>{plan.body.jobs.map((j, i) => <div key={i} className="text-sm leading-6">{data.printers.find(p => p.id === j.printerId)?.code} · {data.checks.find(c => c.id === j.checkId)?.code} · {date(j.startAt)} → {date(j.printEndsAt ?? j.finishAt)}{j.printEndsAt && <> · Bàn in dùng tiếp trong nhóm lúc {date(j.finishAt)}</>}<br /><span className="text-[#A5ADB8]">Dự kiến chuyển sang đóng gói: {date(j.packingAt)}; máy vẫn được giữ chỗ đến khi bàn giao thực tế.</span><BatchSchedule schedule={j.resourceSchedule}/></div>)}{plan.body.blockers.length > 0 && <ul className="space-y-2 text-sm leading-6 text-[#FFB0A7]">{plan.body.blockers.map((b, i) => <li className="break-words" key={i}>{blockerLabel(b, data)}</li>)}</ul>}<p className="text-sm text-[#A5ADB8]">Chưa có ngày giao được xác nhận. Đơn được ưu tiên theo thời điểm khách đặt trước; đây là lịch tạm tính dựa trên các mẻ in đã kiểm tra.</p>{decisionNote && <p className="text-sm">Ghi chú quyết định: {decisionNote}</p>}
 {(canApprove || canDecide) && ['WAITING_DATA', 'PENDING_APPROVAL', 'STALE', 'REJECTED'].includes(plan.status) && <div className="space-y-3">{canApprove && onEdit && <button className={BUTTON} disabled={busy} onClick={onEdit}>Sửa và gửi phiên bản mới</button>}{canDecide && ['WAITING_DATA', 'PENDING_APPROVAL'].includes(plan.status) && <form className="space-y-3" onSubmit={e => { e.preventDefault(); void send({ action: 'APPROVE', id: plan.id, revision: plan.revision, note }); }}><Field label="Ghi chú / lý do quyết định"><input className={INPUT} required value={note} onChange={e => setNote(e.target.value)} maxLength={1000}/></Field><div className="flex flex-wrap gap-3"><button className={`${BUTTON} bg-[#EB4037] text-white`} type="submit" disabled={busy || plan.status !== 'PENDING_APPROVAL'}>Duyệt và giữ chỗ nguồn lực</button><button className={BUTTON} type="button" disabled={busy || !note.trim()} onClick={() => void send({ action: 'REJECT', id: plan.id, revision: plan.revision, note })}>Từ chối và nêu lý do</button></div></form>}</div>}
 <DeletePlanButton plan={plan} canDelete={canDelete} send={send} busy={busy} actionError={actionError}/></article>;
}
export function DeletePlanButton({ plan, canDelete, send, busy, actionError = '' }: {
    plan: Pick<ProductionPlan, 'id' | 'revision' | 'status'>;
    canDelete: boolean;
    send: Command;
    busy: boolean;
    actionError?: string;
}) {
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleteFailed, setDeleteFailed] = useState(false);
    if (!canDelete || !canDeleteProductionPlan(plan.status)) return null;
    return <> <button type="button" className={`${BUTTON} border-[#7C3937] text-[#FF8179]`} disabled={busy} onClick={() => { setDeleteFailed(false); setConfirmDelete(true); }}>Xóa kế hoạch</button>
 {confirmDelete && <ModalDialog title="Xóa kế hoạch in?" onDismiss={() => { if (!busy) setConfirmDelete(false); }}>
   <section className="w-full max-w-lg space-y-4 rounded-xl border border-[#27313C] bg-[#141A21] p-6">
     <h3 className="text-lg font-semibold">Xóa kế hoạch {plan.id.slice(0, 8)}?</h3>
     <p className="text-sm leading-6 text-[#A5ADB8]">Kế hoạch sẽ được gỡ khỏi danh sách. Các đơn hàng vẫn được giữ lại để lập kế hoạch mới; nhật ký thao tác được lưu.</p>
     {deleteFailed && <p role="alert" className="text-sm text-[#FF8179]">{actionError || 'Chưa thể xóa kế hoạch. Hãy tải lại dữ liệu và thử lại.'}</p>}
     <div className="flex flex-wrap justify-end gap-3">
       <button type="button" className={BUTTON} disabled={busy} onClick={() => setConfirmDelete(false)}>Quay lại</button>
       <button type="button" className={`${BUTTON} bg-[#EB4037] text-white`} disabled={busy} onClick={() => { void send({ action: 'DELETE_PLAN', id: plan.id, revision: plan.revision }).then(ok => { if (ok) setConfirmDelete(false); else setDeleteFailed(true); }); }}>{busy ? 'Đang xóa…' : 'Xóa kế hoạch'}</button>
     </div>
   </section>
 </ModalDialog>}</>;
}
export function JobCard({
    job,
    data,
    send,
    busy,
    operator = false,
    canOperate = operator,
    canInspect = operator,
    canCancel = operator,
    operators = [],
    onAssign,
}: {
    job: ProductionJob;
    data: ProductionWorkspace;
    send: Command;
    busy: boolean;
    operator?: boolean;
    canOperate?: boolean;
    canInspect?: boolean;
    canCancel?: boolean;
    operators?: readonly { id: string; name: string }[];
    onAssign?: (step: 'PRINT' | 'QC') => void;
}) {
    const [good, setGood] = useState<Record<string, string>>({});
    const [machineFailure, setMachineFailure] = useState(false);
    const actions: Record<string, {
        action: string;
        label: string;
    }> = {
        QUEUED: { action: 'START', label: 'Bắt đầu in' },
        PRINTING: { action: 'FINISH', label: 'Đã in xong' },
        POST_PROCESSING: { action: 'QC_READY', label: 'Làm sạch xong · Kiểm tra' },
    };
    const next = actions[job.status];
    const printer = data.printers.find(p => p.id === job.printerId);
    const profile = data.revisions.find(r => r.id === job.check.profileRevisionId && r.kind === 'PROFILE');
    const materialLabel = profile?.kind === 'PROFILE' ? `${profile.body.material} · ${profile.body.color}`.trim() : '';
    const totalQty = job.supplies.reduce((sum, a) => sum + a.quantity, 0);
    const isTerminal = ['COMPLETED', 'FAILED', 'CANCELLED'].includes(job.status);
    const stepOrder = ['QUEUED', 'PRINTING', 'POST_PROCESSING', 'QC_PENDING'];
    const stepLabels = ['Chờ in', 'Đang in', 'Làm sạch', 'Kiểm tra'];
    const currentStepIdx = stepOrder.indexOf(job.status);
    const assigneeName = (id?: string | null) => {
        if (!id) return 'Tự làm';
        return operators.find(op => op.id === id)?.name ?? 'Nhân viên';
    };
    // Lấy tên linh kiện tiếng Việt cho dễ đọc thay vì mã băm dài.
    const partName = (revisionId: string | null) => {
        const rev = data.revisions.find(r => r.id === revisionId);
        return rev?.kind === 'COMPONENT' ? rev.body.name : rev?.code ?? 'Linh kiện';
    };
    const orderInfo = (itemId: string) => {
        const found = data.items.find(i => i.id === itemId);
        return found ? { full: found.orderNumber, short: shortOrderNumber(found.orderNumber) } : { full: null, short: itemId.slice(0, 8) };
    };
    const orderCode = (itemId: string) => orderInfo(itemId).short;
    const subtleBtn = 'min-h-9 rounded-lg border border-[#27313C] px-3 py-1.5 text-xs text-[#A5ADB8] hover:border-[#C8A261] hover:text-[#F4F1EA] disabled:cursor-not-allowed disabled:opacity-40';

    return (
        <article className="space-y-3 rounded-xl border border-[#27313C] bg-[#111216] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-[#27313C] bg-[#0B0F14] px-2 py-0.5 text-[11px] text-[#A5ADB8]">Catalogue</span>
                    <h3 className="text-sm font-semibold text-[#F4F1EA]">
                        {printer?.name ?? printer?.code ?? 'Máy in'}
                    </h3>
                    {materialLabel && <span className="text-xs font-medium text-[#C8A261]">{materialLabel}</span>}
                    <span className="text-xs text-[#A5ADB8]">· {totalQty} cụm</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {job.readyToProduce && <StatusBadge tone="success">Sẵn sàng sản xuất</StatusBadge>}
                    <StatusBadge tone={statusTone(job.status)}>{STATUS[job.status] ?? 'Trạng thái khác'}</StatusBadge>
                </div>
            </div>

            {!isTerminal && currentStepIdx >= 0 && (
                <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]" aria-label="Tiến độ mẻ in">
                    {stepLabels.map((label, idx) => (
                        <div
                            key={label}
                            className={
                                'rounded-md px-2 py-1 '
                                + (idx < currentStepIdx
                                    ? 'bg-[#C8A261]/15 text-[#E2C18B]'
                                    : idx === currentStepIdx
                                        ? 'border border-[#C8A261]/60 bg-[#C8A261]/10 font-semibold text-[#F4F1EA]'
                                        : 'bg-[#0B0F14] text-[#737D89]')
                            }
                        >
                            {label}
                        </div>
                    ))}
                </div>
            )}

            <p className="text-xs text-[#A5ADB8]">
                Thời lượng in ước tính: <span className="text-[#F4F1EA]">{formatDuration(job.check.durationMinutes)}</span>
                {onAssign && (job.assignedOperatorId || job.assignedQcId) && (
                    <>
                        {' · '}In: <span className="text-[#F4F1EA]">{assigneeName(job.assignedOperatorId)}</span>
                        {' · '}Kiểm tra: <span className="text-[#F4F1EA]">{assigneeName(job.assignedQcId)}</span>
                    </>
                )}
            </p>
            <ul className="space-y-1 text-sm">
                {job.supplies.map(a => {
                    const ord = orderInfo(a.itemId);
                    return (
                        <li key={a.id} className="text-[#F4F1EA]">
                            {ord.full && onAssign ? (
                                <Link href={orderAdminHref(ord.full)} className="font-mono text-xs font-semibold text-[#C8A261] underline-offset-2 hover:underline">{ord.short}</Link>
                            ) : (
                                <span className="font-mono text-xs font-semibold text-[#C8A261]">{ord.short}</span>
                            )}
                            {' · '}
                            {partName(a.componentRevisionId)} × {a.quantity}
                            {a.inspectedAt ? <span className="ml-2 text-xs text-[#A5ADB8]">({a.good} đạt, {a.failed} lỗi)</span> : null}
                        </li>
                    );
                })}
            </ul>
            {job.status === 'FAILED' && (
                <p className="rounded-lg border border-[#EB4037]/30 bg-[#EB4037]/5 px-3 py-2 text-xs text-[#FFB0A7]">
                    Mẻ có sản phẩm lỗi khi kiểm tra chất lượng hoặc sự cố máy. Phần còn thiếu đã tự quay về bước 1. Xếp lịch in để xếp mẻ in bù.
                </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                    {canOperate && next && (
                        <button className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`} disabled={busy} onClick={() => void send({ action: next.action, id: job.id })}>
                            {next.label}
                        </button>
                    )}
                    {canInspect && job.status === 'QC_PENDING' && (
                        <button
                            type="button"
                            className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
                            disabled={busy}
                            onClick={() => void send({
                                action: 'QC',
                                id: job.id,
                                results: job.supplies.map(a => ({ supplyId: a.id, good: a.quantity, failed: 0 })),
                            })}
                        >
                            Đạt tất cả ({totalQty} cụm)
                        </button>
                    )}
                    {!canOperate && canInspect && !isTerminal && job.status !== 'QC_PENDING' && (
                        <span className="text-xs text-[#C8A261]">Đã giao kiểm tra cho bạn · chờ in xong để kiểm tra</span>
                    )}
                </div>
                {onAssign && !isTerminal && operators.length > 0 && (
                    <details className="text-xs text-[#A5ADB8]">
                        <summary className="cursor-pointer py-1 hover:text-[#F4F1EA]">
                            {job.assignedOperatorId || job.assignedQcId ? 'Đổi người phụ trách' : 'Giao nhân viên (tùy chọn)'}
                        </summary>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {['QUEUED', 'PRINTING', 'POST_PROCESSING'].includes(job.status) && (
                                <button type="button" className={subtleBtn} disabled={busy} onClick={() => onAssign('PRINT')}>
                                    Giao chạy máy
                                </button>
                            )}
                            <button type="button" className={subtleBtn} disabled={busy} onClick={() => onAssign('QC')}>
                                Giao kiểm tra
                            </button>
                        </div>
                    </details>
                )}
            </div>

            {canInspect && job.status === 'QC_PENDING' && (
                <details className="text-xs text-[#A5ADB8]">
                    <summary className="cursor-pointer py-1 hover:text-[#F4F1EA]">Có linh kiện lỗi? Nhập số lượng đạt cụ thể</summary>
                    <form
                        className="mt-2.5 space-y-3 rounded-lg border border-[#27313C] bg-[#0B0F14] p-3"
                        onSubmit={e => {
                            e.preventDefault();
                            void send({
                                action: 'QC',
                                id: job.id,
                                results: job.supplies.map(a => {
                                    const passed = Number(good[a.id] ?? a.quantity);
                                    return { supplyId: a.id, good: passed, failed: a.quantity - passed };
                                }),
                            });
                        }}
                    >
                        {job.supplies.map(a => (
                            <Field key={a.id} label={`${orderCode(a.itemId)} · ${partName(a.componentRevisionId)} (tối đa ${a.quantity})`}>
                                <input
                                    className={INPUT}
                                    required
                                    type="number"
                                    min="0"
                                    max={a.quantity}
                                    step="1"
                                    value={good[a.id] ?? String(a.quantity)}
                                    onChange={e => setGood({ ...good, [a.id]: e.target.value })}
                                />
                            </Field>
                        ))}
                        <button type="submit" className={BUTTON} disabled={busy}>Lưu kết quả kiểm tra</button>
                    </form>
                </details>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#737D89]">
                {canOperate && job.status === 'PRINTING' && (
                    <details>
                        <summary className="cursor-pointer py-0.5 text-[#FFB0A7]/80 hover:text-[#FFB0A7]">Báo mẻ lỗi / sự cố máy</summary>
                        <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-[#27313C] bg-[#0B0F14] p-3">
                            <label className="flex items-center gap-2 text-xs text-[#A5ADB8]">
                                <input type="checkbox" checked={machineFailure} onChange={e => setMachineFailure(e.target.checked)} />
                                Máy gặp sự cố, tạm bảo trì
                            </label>
                            <button className={BUTTON} disabled={busy} onClick={() => void send({ action: 'FAIL', id: job.id, machineFailure })}>
                                Xác nhận báo lỗi
                            </button>
                        </div>
                    </details>
                )}
                {canCancel && job.status === 'QUEUED' && <CancelQueuedJob id={job.id} send={send} busy={busy} />}
            </div>
        </article>
    );
}

export function CancelQueuedJob({ id, send, busy, custom = false }: { id: string; send: Command; busy: boolean; custom?: boolean }) {
    return <details className="space-y-2">
        <summary className="cursor-pointer text-sm text-admin-danger">Hủy mẻ chưa chạy</summary>
        <form className="space-y-2" onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void send({ action: custom ? 'CUSTOM_CANCEL_QUEUED' : 'CANCEL_QUEUED', id, reason: String(fields.get('reason')).trim() });
        }}>
            <p className="text-sm text-admin-secondary">Vật liệu đã giữ cho mẻ sẽ về kho. Đơn vẫn nằm trong hàng đợi để xếp mẻ mới.</p>
            <Field label="Lý do hủy mẻ"><input className={INPUT} name="reason" required maxLength={1000} /></Field>
            <button type="submit" className={BUTTON} disabled={busy}>Xác nhận hủy mẻ</button>
        </form>
    </details>;
}
