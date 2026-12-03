'use client';
// Thẻ rà soát phương án sản xuất: giữ thông tin quyết định luôn hiện rõ, ẩn chi tiết kỹ thuật vào mục mở rộng.

import { useState } from 'react';
import Link from 'next/link';
import type { ProductionPlan, ProductionWorkspace } from '../../../contracts/production';
import { canDeleteProductionPlan } from '../../../domain/production/plan-policy';
import type { RoleCode } from '../../../lib/auth-roles';
import { StatusBadge } from '../ui';
import { printProductionPlan } from './print-production-plan';
import { DeletePlanButton } from './ProductionPanels';
import {
  PLAN_STATUS_LABEL,
  buildCompactPlanItemRow,
  describePlanBlocker,
  formatDuration,
  getPlanComponentName,
  getPlanOrderLabel,
  getPlanOrderNumber,
  orderAdminHref,
  planTone,
} from './production-plan-helpers';

const PLAN_BTN = 'min-h-11 rounded-lg border border-[#27313C] px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent disabled:cursor-not-allowed disabled:opacity-40';

export interface DecisionPlanCardProps {
  plan: ProductionPlan;
  workspace: ProductionWorkspace;
  role: RoleCode;
  canManage: boolean;
  busy: boolean;
  inFlightAction?: string | null;
  error: string;
  rejectNote?: string;
  onRejectNoteChange?: (value: string) => void;
  onOpenConfig?: () => void;
  onReplan?: () => void;
  replanLabel?: string;
  onError: (message: string) => void;
  onSend: (input: Record<string, unknown>, successMessage: string) => Promise<boolean>;
}

export function DecisionPlanCard({
  plan,
  workspace,
  role,
  canManage,
  busy,
  inFlightAction = null,
  error,
  rejectNote: controlledRejectNote,
  onRejectNoteChange,
  onOpenConfig,
  onReplan,
  replanLabel,
  onError,
  onSend,
}: DecisionPlanCardProps) {
  const [localRejectNote, setLocalRejectNote] = useState('');
  const rejectNote = controlledRejectNote ?? localRejectNote;
  const setRejectNote = (next: string) => {
    if (onRejectNoteChange) onRejectNoteChange(next);
    else setLocalRejectNote(next);
  };

  const includedOrders = new Set(plan.body.itemIds.map((id) => workspace.items.find((i) => i.id === id)?.orderId).filter(Boolean));
  const sharedRuns = plan.body.jobs.filter(
    (job) => new Set(job.allocations.map((a) => workspace.items.find((i) => i.id === a.itemId)?.orderId).filter(Boolean)).size > 1,
  ).length;
  const totalMinutes = plan.body.jobs.reduce((sum, job) => {
    const s = Date.parse(job.startAt);
    const e = Date.parse(job.printEndsAt ?? job.finishAt);
    return Number.isFinite(s) && Number.isFinite(e) && e >= s ? sum + (e - s) / 60_000 : sum;
  }, 0);
  const approveLocked = plan.status !== 'PENDING_APPROVAL' || plan.body.blockers.length > 0;
  const canAutoFixBlockers = role === 'ADMIN' && plan.body.blockers.some(
    (b) => b.startsWith('BOM_NOT_PUBLISHED') || b.startsWith('INVENTORY_UNKNOWN') || b.startsWith('PROFILE_NOT_PUBLISHED'),
  );
  const blockerText = (code: string) => describePlanBlocker(workspace, code);
  const isApproving = busy && inFlightAction === 'APPROVE';
  const isRejecting = busy && inFlightAction === 'REJECT';

  const approveDisabledReason = plan.body.blockers.length > 0
    ? 'Bổ sung mục đang thiếu ở trên rồi bấm lập lại trước khi duyệt.'
    : plan.status !== 'PENDING_APPROVAL'
      ? 'Lịch này chưa sẵn sàng để duyệt.'
      : null;

  const orderProductLabel = (orderNumber: string) => {
    const names = [...new Set(
      plan.body.itemIds
        .map((id) => workspace.items.find((i) => i.id === id))
        .filter((item): item is NonNullable<typeof item> => item !== undefined && item.orderNumber === orderNumber)
        .map((item) => workspace.variants.find((v) => v.id === item.variantId)?.name ?? item.sku),
    )];
    return names.join(', ');
  };

  const summaryBits = [
    `${includedOrders.size} đơn`,
    plan.body.jobs.length === 0 && plan.body.blockers.length === 0
      ? 'Lấy sẵn từ kho'
      : `${plan.body.jobs.length} mẻ in${sharedRuns > 0 ? ` (${sharedRuns} mẻ gộp)` : ''}`,
    totalMinutes > 0 ? `~${formatDuration(totalMinutes)}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <article className="space-y-4 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-[#F4F1EA]">
              {plan.body.blockers.length > 0 ? 'Lịch in cần bổ sung dữ liệu' : 'Lịch in tối ưu đề xuất'}
            </h3>
            <StatusBadge tone={planTone(plan.status)}>{PLAN_STATUS_LABEL[plan.status] ?? plan.status}</StatusBadge>
          </div>
          <p className="text-xs text-[#A5ADB8]">{summaryBits}</p>
        </div>
        <button
          type="button"
          className="min-h-9 rounded-lg border border-[#27313C] px-3 py-1.5 text-xs text-[#A5ADB8] hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
          onClick={async () => {
            try {
              await printProductionPlan(plan, workspace, blockerText);
            } catch (err) {
              onError(err instanceof Error ? err.message : 'Không mở được bản in.');
            }
          }}
        >
          In / PDF
        </button>
      </div>

      {plan.body.blockers.length > 0 && (
        <div className="space-y-2.5 rounded-lg border border-[#EB4037]/40 bg-[#EB4037]/5 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-[#FFB0A7]">Chưa thể tạo mẻ in ({plan.body.blockers.length} mục đang thiếu)</p>
            <div className="flex flex-wrap gap-2">
              {canAutoFixBlockers && (
                <button
                  type="button"
                  className="min-h-9 rounded-lg bg-[#C8A261] px-3 py-1.5 text-xs font-semibold text-[#0B0B0E] hover:bg-[#B89251] disabled:opacity-40"
                  disabled={busy}
                  onClick={() => void onSend({ action: 'AUTO_CONFIGURE' }, 'Đã tự bổ sung dữ liệu thiếu. Hãy bấm lập lại phương án.')}
                >
                  Tự bổ sung dữ liệu thiếu
                </button>
              )}
              {role === 'ADMIN' && onOpenConfig && (
                <button
                  type="button"
                  className="min-h-9 rounded-lg border border-[#27313C] px-3 py-1.5 text-xs text-[#F4F1EA] hover:border-[#C8A261]"
                  onClick={onOpenConfig}
                >
                  Mở Cài đặt xưởng
                </button>
              )}
            </div>
          </div>
          <ul className="list-inside list-disc space-y-1 text-xs text-[#FFB0A7]">
            {plan.body.blockers.map((blocker, idx) => (
              <li key={`${blocker}:${idx}`}>{blockerText(blocker)}</li>
            ))}
          </ul>
        </div>
      )}

      {plan.body.jobs.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#A5ADB8]">
            Các mẻ cần in ({plan.body.jobs.length})
          </p>
          <div className="divide-y divide-[#27313C] rounded-lg border border-[#27313C] bg-[#0B0F14]">
            {[...plan.body.jobs]
              .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
              .map((job, idx) => {
                const printer = workspace.printers.find((p) => p.id === job.printerId);
                const check = workspace.checks.find((c) => c.id === job.checkId);
                const profile = check ? workspace.revisions.find((r) => r.id === check.profileRevisionId && r.kind === 'PROFILE') : undefined;
                const matLabel = profile?.kind === 'PROFILE' ? `${profile.body.material} · ${profile.body.color}`.trim() : 'Theo cấu hình máy';
                const jobOrders = [...new Set(job.allocations.map((a) => getPlanOrderNumber(workspace, a.itemId)).filter((v): v is string => Boolean(v)))];
                const totalPieces = job.allocations.reduce((s, a) => s + a.quantity, 0);
                const mins = Math.max(0, (Date.parse(job.printEndsAt ?? job.finishAt) - Date.parse(job.startAt)) / 60_000);
                return (
                  <div key={`${job.checkId}:${idx}`} className="space-y-1.5 p-3.5 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-[#737D89]">Mẻ {idx + 1}</span>
                        <span className="font-semibold text-[#F4F1EA]">{printer?.name ?? 'Máy in'}</span>
                        <span className="text-xs font-medium text-[#C8A261]">{matLabel}</span>
                        {jobOrders.length > 1 && (
                          <span className="rounded bg-[#C8A261]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#E2C18B]">
                            Gộp {jobOrders.length} đơn
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[#A5ADB8]">
                        Thời lượng in ước tính: <strong className="font-medium text-[#F4F1EA]">{formatDuration(mins)}</strong>
                      </span>
                    </div>
                    {jobOrders.length > 0 && (
                      <p className="text-xs text-[#A5ADB8]">
                        In cho:{' '}
                        {jobOrders.map((ord, oIdx) => {
                          const prod = orderProductLabel(ord);
                          return (
                            <span key={ord}>
                              {oIdx > 0 ? ', ' : ''}
                              <Link href={orderAdminHref(ord)} className="font-mono text-[#C8A261] underline-offset-2 hover:underline">
                                {getPlanOrderLabel(workspace, job.allocations.find((a) => getPlanOrderNumber(workspace, a.itemId) === ord)?.itemId ?? '')}
                              </Link>
                              {prod ? <span className="text-[#F4F1EA]"> ({prod})</span> : null}
                            </span>
                          );
                        })}
                        <span className="text-[#737D89]"> · {totalPieces} cụm</span>
                      </p>
                    )}
                    <details className="text-xs text-[#737D89]">
                      <summary className="cursor-pointer py-0.5 hover:text-[#F4F1EA]">
                        Chi tiết linh kiện trong mẻ
                      </summary>
                      <div className="mt-2 space-y-2 border-t border-[#27313C] pt-2 text-[#A5ADB8]">
                        {check && <p>Mẻ mẫu: <span className="font-mono text-[#F4F1EA]">{check.code}</span> · {check.materialQuantity} g/ml</p>}
                        <ul className="space-y-1">
                          {job.allocations.map((a, aIdx) => (
                            <li key={`${a.itemId}:${a.componentRevisionId}:${aIdx}`}>
                              {getPlanOrderLabel(workspace, a.itemId)} → {getPlanComponentName(workspace, a.componentRevisionId)} × {a.quantity}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </details>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-xs font-medium text-[#A5ADB8]">
          Thứ tự hoàn thiện đơn (đặt trước xong trước)
        </p>
        <ul className="divide-y divide-[#27313C] rounded-lg border border-[#27313C] bg-[#0B0F14] text-sm">
          {plan.body.itemIds.map((itemId, idx) => {
            const row = buildCompactPlanItemRow(workspace, itemId, plan);
            if (!row) return null;
            return (
              <li key={itemId} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="flex min-w-0 items-baseline gap-2.5">
                  <span className="font-mono text-xs text-[#737D89]">#{idx + 1}</span>
                  <div className="min-w-0">
                    <Link
                      href={orderAdminHref(row.fullOrderNumber)}
                      className="font-mono font-semibold text-[#C8A261] underline-offset-2 hover:underline"
                    >
                      {row.orderNumber}
                    </Link>
                    <span className="ml-2 text-[#F4F1EA]">{row.name} × {row.quantity}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {row.stockCount > 0 && <span className="rounded bg-white/5 px-2 py-0.5 text-[#F4F1EA]">Có sẵn kho: {row.stockCount}</span>}
                  {!row.hasBom ? (
                    <span className="text-[#FFB0A7]">Thiếu thông số in</span>
                  ) : row.missingUnits === 0 && plan.body.blockers.length === 0 ? (
                    <span className="text-admin-success">Đủ hàng trong kho</span>
                  ) : row.plannedUnits > 0 ? (
                    <span className="text-[#C8A261]">In {row.plannedUnits} cụm</span>
                  ) : (
                    <span className="text-[#FFB0A7]">{row.missingInv ? 'Chưa kiểm kho' : 'Chưa xếp mẻ'}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {canManage && ['WAITING_DATA', 'PENDING_APPROVAL'].includes(plan.status) && (
        <div className="space-y-3 border-t border-[#27313C] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={`${PLAN_BTN} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
                disabled={busy || approveLocked}
                onClick={() => void onSend({ action: 'APPROVE', id: plan.id, revision: plan.revision, note: 'Đã duyệt kế hoạch sản xuất.' }, 'Đã duyệt kế hoạch và tạo mẻ in.')}
              >
                {isApproving ? 'Đang duyệt và tạo mẻ in…' : 'Duyệt kế hoạch và tạo mẻ in'}
              </button>
              {onReplan && (
                <button
                  type="button"
                  className={
                    approveLocked
                      ? `${PLAN_BTN} border-[#C8A261] bg-[#C8A261] font-semibold text-[#0B0B0E] hover:bg-[#B89251]`
                      : `${PLAN_BTN} text-[#A5ADB8] hover:border-[#C8A261] hover:text-[#F4F1EA]`
                  }
                  disabled={busy}
                  onClick={onReplan}
                >
                  {replanLabel || 'Lập lại phương án'}
                </button>
              )}
            </div>
            {role === 'ADMIN' && canDeleteProductionPlan(plan.status) && (
              <DeletePlanButton
                plan={plan}
                canDelete={role === 'ADMIN'}
                busy={busy}
                actionError={error}
                send={(input) => onSend(input as Record<string, unknown>, 'Đã xóa phương án nháp.')}
              />
            )}
          </div>
          {approveDisabledReason && (
            <p className="text-xs text-[#FFB0A7]">{approveDisabledReason}</p>
          )}
          <details className="text-xs text-[#A5ADB8]">
            <summary className="cursor-pointer py-1 hover:text-[#F4F1EA]">
              Không ưng lịch này? Ghi chú yêu cầu sửa
            </summary>
            <form
              className="mt-2 flex flex-col gap-2 sm:flex-row"
              onSubmit={async (event) => {
                event.preventDefault();
                const note = rejectNote.trim();
                if (!note) return;
                const ok = await onSend({ action: 'REJECT', id: plan.id, revision: plan.revision, note }, 'Đã ghi nhận yêu cầu sửa phương án.');
                if (ok) setRejectNote('');
              }}
            >
              <input
                name="note"
                aria-label="Lý do yêu cầu sửa kế hoạch"
                required
                maxLength={1000}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                disabled={busy}
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-[#27313C] bg-[#08090C] px-3 text-sm text-[#F4F1EA]"
                placeholder="Ghi chú lý do cần điều chỉnh..."
              />
              <button type="submit" className={PLAN_BTN} disabled={busy || !rejectNote.trim()}>
                {isRejecting ? 'Đang gửi…' : 'Yêu cầu sửa'}
              </button>
            </form>
          </details>
        </div>
      )}
    </article>
  );
}
