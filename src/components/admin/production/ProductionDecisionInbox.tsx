'use client';
// Khối Lập kế hoạch cho đơn catalogue: xem đơn chờ, tạo phương án theo giờ Việt Nam, rà soát và duyệt tạo mẻ in.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { ApiResponse } from '../../../contracts/api';
import type { ProductionWorkspace } from '../../../contracts/production';
import { planningCandidates, planningScopes } from '../../../domain/production/order-scope';
import type { RoleCode } from '../../../lib/auth-roles';
import { shortOrderNumber } from '../../../lib/format';
import { StatusBadge } from '../ui';
import { DecisionPlanCard } from './DecisionPlanCard';
import {
  describePlanningMode,
  formatShortDay,
  orderAdminHref,
} from './production-plan-helpers';
import { JobCard } from './ProductionPanels';

const BTN = 'min-h-11 rounded-lg border border-[#27313C] px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent disabled:cursor-not-allowed disabled:opacity-40';

export interface ProductionDecisionInboxProps {
  role: RoleCode;
  workspace?: ProductionWorkspace | null;
  externalSend?: (input: Record<string, unknown>, successMessage: string) => Promise<boolean>;
  externalBusy?: boolean;
  inFlightAction?: string | null;
  externalError?: string;
  externalNotice?: string;
  requestedStart?: string;
  onRequestedStartChange?: (value: string) => void;
  rejectNote?: string;
  onRejectNoteChange?: (value: string) => void;
  onOpenConfig?: () => void;
  onViewJobs?: () => void;
  onChanged?: () => void;
}

export function ProductionDecisionInbox({
  role,
  workspace: externalWorkspace,
  externalSend,
  externalBusy,
  inFlightAction = null,
  externalError,
  externalNotice,
  requestedStart: controlledStart,
  onRequestedStartChange,
  rejectNote,
  onRejectNoteChange,
  onOpenConfig,
  onViewJobs,
  onChanged,
}: ProductionDecisionInboxProps) {
  // Giữ useState<ProductionWorkspace | null>(null) ở vị trí đầu để tương thích test SSR truyền snapshot.
  const [localData, setLocalData] = useState<ProductionWorkspace | null>(null);
  const [loading, setLoading] = useState(!externalWorkspace);
  const [localBusy, setLocalBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [localNotice, setLocalNotice] = useState('');
  const [localAction, setLocalAction] = useState<string | null>(null);
  const lock = useRef(false);
  const retry = useRef<{ payload: string; key: string } | null>(null);
  const isControlled = externalWorkspace !== undefined;
  const canManage = role === 'ADMIN';

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const response = await fetch('/api/workshop/production', { cache: 'no-store', signal });
      const body: ApiResponse<ProductionWorkspace> = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.success ? 'Không tải được hàng đợi sản xuất.' : body.error);
      }
      if (!signal?.aborted) {
        setLocalData(body.data);
        setLocalError('');
      }
    } catch (cause) {
      if (!signal?.aborted) setLocalError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isControlled) return;
    const controller = new AbortController();
    const initialLoad = window.setTimeout(() => void load(controller.signal), 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 30_000);
    return () => {
      controller.abort();
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
    };
  }, [isControlled, load]);

  async function standaloneSend(input: Record<string, unknown>, successMessage: string) {
    if (lock.current) return false;
    lock.current = true;
    const action = typeof input.action === 'string' ? input.action : 'UPDATE';
    setLocalBusy(true);
    setLocalAction(action);
    setLocalError('');
    setLocalNotice('');
    const payload = JSON.stringify(input);
    if (retry.current?.payload !== payload) {
      retry.current = { payload, key: crypto.randomUUID() };
    }
    try {
      const response = await fetch('/api/workshop/production', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': retry.current.key },
        body: payload,
      });
      const body: ApiResponse<{ status?: string; explanation?: string }> = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.success ? 'Không thể cập nhật kế hoạch.' : body.error);
      }
      retry.current = null;
      setLocalNotice(
        body.data.status === 'STALE'
          ? 'Dữ liệu xưởng hoặc lịch máy vừa thay đổi nên phương án không còn khớp. Hãy bấm Lập lại phương án.'
          : body.data.explanation ?? successMessage,
      );
      await load();
      onChanged?.();
      return true;
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : 'Không thể cập nhật kế hoạch.');
      return false;
    } finally {
      lock.current = false;
      setLocalBusy(false);
      setLocalAction(null);
    }
  }

  const send = externalSend ?? standaloneSend;
  const busy = externalBusy ?? localBusy;
  const activeAction = inFlightAction ?? localAction;
  const error = isControlled ? (externalError ?? '') : localError;
  const notice = isControlled ? (externalNotice ?? '') : localNotice;
  void controlledStart;
  void onRequestedStartChange;

  const data = externalWorkspace ?? localData;

  if (!isControlled && loading && !data) {
    return <section className="py-5 text-sm text-[#A5ADB8]" aria-label="Kế hoạch sản xuất">Đang tải kế hoạch…</section>;
  }
  if (!data) {
    return (
      <section className="space-y-3 rounded-xl border border-[#27313C] p-4" aria-label="Kế hoạch sản xuất">
        <p role="alert" className="text-sm text-[#FFB0A7]">{error || 'Không tải được dữ liệu xưởng.'}</p>
        {!isControlled && <button type="button" className={BTN} onClick={() => void load()}>Thử lại</button>}
      </section>
    );
  }

  const workspace = data;
  const serverTime = Date.parse(workspace.serverTime);
  const scopeUntil = Number.isFinite(serverTime) ? workspace.serverTime : undefined;
  const pendingItems = workspace.planningSince ? planningCandidates(workspace, workspace.planningSince, scopeUntil) : [];

  const orders = new Map<string, typeof pendingItems>();
  for (const item of pendingItems) orders.set(item.orderNumber, [...(orders.get(item.orderNumber) ?? []), item]);

  const publishedBoms = new Set(workspace.revisions.filter((r) => r.kind === 'BOM' && r.status === 'PUBLISHED').map((r) => r.id));
  const hasBom = (item: typeof pendingItems[number]) => !!item.bomRevisionId && publishedBoms.has(item.bomRevisionId);
  const waitingOrderCount = [...orders.values()].filter((items) => items.some((item) => !hasBom(item))).length;

  const waves = workspace.planningSince
    ? planningScopes(workspace, workspace.planningSince, 100, scopeUntil, 2).filter((scope) => scope.every(hasBom))
    : [];
  const activeWave = waves[0] ?? [];
  const activeWaveOrders = new Map<string, typeof pendingItems>();
  for (const item of activeWave) activeWaveOrders.set(item.orderNumber, [...(activeWaveOrders.get(item.orderNumber) ?? []), item]);
  const waveOrderCount = activeWaveOrders.size;
  const laterOrderCount = waves.slice(1).reduce((sum, w) => sum + new Set(w.map((i) => i.orderId)).size, 0);
  const waveRangeText = activeWave.length > 0
    ? `${formatShortDay(activeWave[0].placedAt)} – ${formatShortDay(activeWave[activeWave.length - 1].placedAt)}`
    : '';

  const reviewPlans = workspace.plans.filter((plan) => ['WAITING_DATA', 'PENDING_APPROVAL'].includes(plan.status));
  const pendingItemIds = new Set(pendingItems.map((item) => item.id));
  const latestStalePlan = reviewPlans.length === 0 && pendingItemIds.size > 0
    ? workspace.plans.find((plan) => plan.status === 'STALE' && plan.body.itemIds.some((id) => pendingItemIds.has(id))) ?? null
    : null;
  const latestRejectedPlan = reviewPlans.length === 0 && !latestStalePlan && pendingItemIds.size > 0
    ? workspace.plans.find((plan) => plan.status === 'REJECTED' && plan.body.itemIds.some((id) => pendingItemIds.has(id))) ?? null
    : null;
  const activeJobs = workspace.jobs.filter((job) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(job.status));
  const planningMode = describePlanningMode(workspace.agent);
  const isGenerating = busy && activeAction === 'RUN_AGENT';
  const needsReplan = Boolean(latestStalePlan || latestRejectedPlan);

  const handleRunPlan = () => {
    void send(
      { action: 'RUN_AGENT', itemIds: activeWave.map((item) => item.id) },
      'Đã tạo phương án gom mẻ tối ưu. Xem nhanh bên dưới rồi bấm duyệt để tạo mẻ in.',
    );
  };

  return (
    <section className="space-y-4" aria-label="Xếp lịch in">
      {!isControlled && (error || notice) && (
        <p role={error ? 'alert' : 'status'} className={`rounded-lg border border-[#27313C] bg-[#111216] px-4 py-3 text-sm ${error ? 'text-[#FFB0A7]' : 'text-admin-success'}`}>
          {error || notice}
        </p>
      )}

      {latestStalePlan && (
        <div role="status" className="rounded-xl border border-[#C8A261]/50 bg-[#C8A261]/10 px-4 py-3 text-sm text-[#F4F1EA]">
          <p className="font-medium text-[#E2C18B]">Phương án trước đã cũ vì dữ liệu xưởng vừa thay đổi.</p>
          <p className="mt-0.5 text-xs text-[#A5ADB8]">
            Bấm &ldquo;Lập lại phương án&rdquo; bên dưới để cập nhật mẻ in mới.
          </p>
        </div>
      )}

      {latestRejectedPlan && (
        <p className="rounded-xl border border-[#C8A261]/30 bg-[#C8A261]/5 px-4 py-2.5 text-xs text-[#C8A261]">
          Phương án trước đã yêu cầu sửa: &ldquo;{latestRejectedPlan.decisionNote ?? 'Yêu cầu sửa'}&rdquo;.
        </p>
      )}

      {waitingOrderCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C8A261]/40 bg-[#C8A261]/10 p-4 text-sm">
          <div>
            <p className="font-medium text-[#F4F1EA]">Có {waitingOrderCount} đơn chưa có thông số in sản phẩm.</p>
            <p className="mt-0.5 text-xs text-[#A5ADB8]">Bấm tự thiết lập để hệ thống điền thông số mặc định ngay.</p>
          </div>
          {role === 'ADMIN' && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="min-h-10 rounded-lg bg-[#C8A261] px-4 py-2 text-xs font-semibold text-[#0B0B0E] hover:bg-[#B89251] disabled:opacity-40"
                disabled={busy}
                onClick={() => void send({ action: 'AUTO_CONFIGURE' }, 'Đã tự thiết lập thông số in cho toàn bộ sản phẩm.')}
              >
                Tự thiết lập ngay
              </button>
              {onOpenConfig && (
                <button
                  type="button"
                  className="min-h-10 rounded-lg border border-[#27313C] px-3 py-2 text-xs text-[#F4F1EA] hover:border-[#C8A261]"
                  onClick={onOpenConfig}
                >
                  Mở Cài đặt xưởng
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {reviewPlans.length === 0 && canManage && waveOrderCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[#F4F1EA]">
                {waveOrderCount} đơn sẵn sàng xếp mẻ in
              </h2>
              {waveRangeText && <span className="text-xs text-[#A5ADB8]">({waveRangeText})</span>}
              {laterOrderCount > 0 && (
                <StatusBadge tone="neutral">+{laterOrderCount} đơn đợt sau</StatusBadge>
              )}
            </div>
            <p className="text-xs text-[#A5ADB8]">
              Hệ thống tự gộp chung bàn in cho nhanh, ưu tiên hoàn thiện đơn đặt trước.
            </p>
          </div>
          <button
            type="button"
            className={`${BTN} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
            disabled={busy}
            onClick={handleRunPlan}
          >
            {isGenerating
              ? 'Đang lập phương án…'
              : needsReplan
                ? `Lập lại phương án · ${waveOrderCount} đơn`
                : `Gợi ý mẻ in tối ưu · ${waveOrderCount} đơn`}
          </button>
        </div>
      )}

      {reviewPlans.length > 0 && (
        <div className="space-y-3">
          <DecisionPlanCard
            key={`${reviewPlans[0].id}:${reviewPlans[0].revision}`}
            plan={reviewPlans[0]}
            workspace={workspace}
            role={role}
            canManage={canManage}
            busy={busy}
            inFlightAction={activeAction}
            error={error}
            rejectNote={rejectNote}
            onRejectNoteChange={onRejectNoteChange}
            onOpenConfig={onOpenConfig}
            onReplan={canManage && waveOrderCount > 0 ? handleRunPlan : undefined}
            replanLabel={isGenerating ? 'Đang lập phương án…' : `Lập lại phương án · ${waveOrderCount} đơn`}
            onError={isControlled ? () => {} : setLocalError}
            onSend={send}
          />
        </div>
      )}

      {reviewPlans.length === 0 && pendingItems.length > 0 && (
        <div className="space-y-2 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-5">
          <p className="text-xs font-medium text-[#A5ADB8]">
            Thứ tự đơn chờ in (đặt trước làm trước · {orders.size} đơn)
          </p>
          <ul className="divide-y divide-[#27313C] text-sm">
            {[...orders.entries()].map(([orderNumber, items], idx) => {
              const missingBom = items.some((item) => !hasBom(item));
              return (
                <li key={orderNumber} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0">
                  <div className="flex min-w-0 items-baseline gap-2.5">
                    <span className="font-mono text-xs text-[#737D89]">#{idx + 1}</span>
                    <div className="min-w-0">
                      <Link
                        href={orderAdminHref(orderNumber)}
                        className="font-mono font-semibold text-[#C8A261] underline-offset-2 hover:underline"
                      >
                        {shortOrderNumber(orderNumber)}
                      </Link>
                      <span className="ml-2 text-[#F4F1EA]">
                        {items.map((i) => `${workspace.variants.find((v) => v.id === i.variantId)?.name ?? i.sku} ×${i.quantity}`).join(', ')}
                      </span>
                      {missingBom && (
                        <p className="mt-0.5 text-xs text-[#FFB0A7]">Chưa có thông số in sản phẩm.</p>
                      )}
                    </div>
                  </div>
                  <span className="text-xs text-[#A5ADB8]">Đặt ngày {formatShortDay(items[0].placedAt)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {reviewPlans.length === 0 && pendingItems.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#27313C] bg-[#111216] p-5">
          <p className="text-sm text-[#A5ADB8]">Chưa có đơn mới chờ xếp lịch in.</p>
          {onViewJobs && activeJobs.length > 0 && (
            <button
              type="button"
              onClick={onViewJobs}
              className={`${BTN} border-[#C8A261] text-[#E2C18B]`}
            >
              Sang 2. Đang in ({activeJobs.length}) →
            </button>
          )}
        </div>
      )}

      <p className="px-1 text-[11px] text-[#737D89]" title={planningMode.detail}>
        {planningMode.label}
      </p>

      {!isControlled && !onViewJobs && activeJobs.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Mẻ in đang mở</h3>
          {activeJobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              data={workspace}
              send={(input) => send(input as Record<string, unknown>, 'Đã cập nhật mẻ in.')}
              busy={busy}
              operator={role === 'ADMIN'}
            />
          ))}
        </div>
      )}
    </section>
  );
}
