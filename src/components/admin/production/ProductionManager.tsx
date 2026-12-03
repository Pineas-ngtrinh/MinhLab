'use client';
// Bàn điều phối sản xuất tại /admin/san-xuat: hiển thị từng bước rõ ràng (Lập kế hoạch · In và kiểm tra · Đóng gói · Giao hàng) và Cấu hình xưởng tách riêng.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../context/AuthContext';
import { planningCandidates } from '../../../domain/production/order-scope';
import { MyTasksWorkspace } from '../my-tasks/MyTasksWorkspace';
import { CustomBatchRow } from './CustomBatchRow';
import { CustomApprovalCard, customItemMissingQuantity } from './CustomProductionPanel';
import { ProductionAssignModal, type ProductionAssignTarget } from './ProductionAssignModal';
import {
  ProductionDataConfigPanel,
  ProductionEditorModal,
  ProductionMachinesConfigPanel,
  type ProductionEditorTarget,
} from './ProductionConfigPanels';
import { ProductionDecisionInbox } from './ProductionDecisionInbox';
import { BUTTON } from './ProductionForms';
import { ProductionPackingSection } from './ProductionPackingSection';
import { describePackingWaitReason } from './production-plan-helpers';
import { JobCard, PlanCard } from './ProductionPanels';
import { ShippingHandoverSection } from './ShippingHandoverSection';
import { useProductionWorkspace } from './useProductionWorkspace';
import { useShippingHandover } from './useShippingHandover';

export type ProductionStage = 'PLAN' | 'PRINT_QC' | 'PACK' | 'SHIP' | 'CONFIG';
type ConfigSubTab = 'DATA' | 'MACHINES';

const STAGE_STORAGE_KEY = 'minhlab.production.stage';
const VALID_STAGES = new Set<ProductionStage>(['PLAN', 'PRINT_QC', 'PACK', 'SHIP', 'CONFIG']);

function readSavedStage(): ProductionStage {
  if (typeof window === 'undefined') return 'PLAN';
  try {
    const raw = window.sessionStorage.getItem(STAGE_STORAGE_KEY);
    return raw && VALID_STAGES.has(raw as ProductionStage) ? (raw as ProductionStage) : 'PLAN';
  } catch {
    return 'PLAN';
  }
}

export function ProductionManager() {
  const { user, isAuthReady } = useAuth();
  const router = useRouter();
  const allowed = !!user && ['ADMIN', 'WORKSHOP_OPERATOR'].includes(user.role);
  const admin = user?.role === 'ADMIN';

  const [stage, setStage] = useState<ProductionStage>('PLAN');
  const [configSubTab, setConfigSubTab] = useState<ConfigSubTab>('DATA');
  const [editor, setEditor] = useState<ProductionEditorTarget | null>(null);
  const [assignTarget, setAssignTarget] = useState<ProductionAssignTarget | null>(null);
  // Giữ nháp nhập liệu khi chủ xưởng chuyển giữa các bước.
  const [requestedStart, setRequestedStart] = useState('');
  const [rejectNote, setRejectNote] = useState('');

  const {
    data,
    loading,
    error,
    notice,
    lastSuccess,
    busy,
    inFlightAction,
    reload,
    setError,
    triggerReload,
    refresh,
    send,
  } = useProductionWorkspace({
    isAuthReady,
    admin,
    userId: user?.id,
  });

  const shippingHandover = useShippingHandover(isAuthReady && admin, reload, triggerReload);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = readSavedStage();
      if (saved !== 'PLAN') setStage(saved);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (isAuthReady && !allowed) router.replace(user ? '/admin' : '/dang-nhap');
  }, [isAuthReady, allowed, router, user]);

  function selectStage(next: ProductionStage) {
    setStage(next);
    try {
      window.sessionStorage.setItem(STAGE_STORAGE_KEY, next);
    } catch {
      // Bỏ qua nếu trình duyệt chặn sessionStorage.
    }
  }

  const formSend = async (input: unknown) => {
    const ok = await send(input);
    if (ok) setEditor(null);
    return ok;
  };

  if (!isAuthReady || !allowed) {
    return (
      <div className="admin-theme min-h-screen bg-admin-canvas px-6 py-20 text-sm text-admin-secondary" role="status">
        Đang kiểm tra quyền truy cập…
      </div>
    );
  }

  if (user?.role === 'WORKSHOP_OPERATOR') {
    return (
      <div className="admin-theme min-h-screen bg-admin-canvas text-admin-text">
        <div className="mx-auto min-h-[70vh] max-w-5xl space-y-5 px-4 pb-24 pt-6 sm:px-8">
          <Link href="/admin" className="inline-block py-1 text-sm text-admin-accent">← Về bàn làm việc</Link>
          <MyTasksWorkspace userId={user.id} />
        </div>
      </div>
    );
  }

  const pendingItems = data?.planningSince
    ? planningCandidates(data, data.planningSince, data.serverTime)
    : [];
  const pendingOrdersCount = new Set(pendingItems.map((i) => i.orderId)).size;
  const reviewPlans = data?.plans.filter((p) => ['WAITING_DATA', 'PENDING_APPROVAL'].includes(p.status)) ?? [];
  const processedPlans = data?.plans.filter((p) => !['WAITING_DATA', 'PENDING_APPROVAL'].includes(p.status)) ?? [];

  const publishedBoms = new Set((data?.revisions ?? []).filter((r) => r.kind === 'BOM' && r.status === 'PUBLISHED').map((r) => r.id));
  const hasMissingConfig = pendingItems.some((i) => !i.bomRevisionId || !publishedBoms.has(i.bomRevisionId))
    || reviewPlans.some((p) => p.body.blockers.length > 0);

  const customItems = data?.custom.items ?? [];
  const customBatches = data?.custom.batches ?? [];
  const customItemsNeedingBatch = customItems
    .map((item) => ({
      item,
      missing: customItemMissingQuantity(item, customBatches.filter((b) => b.itemId === item.id)),
    }))
    .filter(({ item, missing }) => missing > 0 && !item.packedAt);

  const activeJobs = data?.jobs.filter((j) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(j.status)) ?? [];
  const doneJobs = data?.jobs.filter((j) => ['COMPLETED', 'FAILED', 'CANCELLED'].includes(j.status)) ?? [];
  const activeCustomBatches = customBatches.filter((b) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(b.status));
  const doneCustomBatches = customBatches.filter((b) => ['COMPLETED', 'FAILED', 'CANCELLED'].includes(b.status));

  const packingItems = data?.items.filter((i) => (i.groupId || i.stockReserved) && !i.dispatchReadyAt) ?? [];
  const packedItems = data?.items.filter((i) => (i.groupId || i.stockReserved) && !!i.dispatchReadyAt) ?? [];
  const customPackingItems = customItems.filter((i) => !i.readyAt);
  const packedCustomItems = customItems.filter((i) => !!i.readyAt);

  const readyCataloguePackCount = data
    ? packingItems.filter((i) => !describePackingWaitReason(data, i)).length
    : 0;
  const readyCustomPackCount = customPackingItems.filter((item) => {
    const batches = customBatches.filter((b) => b.itemId === item.id);
    const openBatch = batches.some((b) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(b.status));
    const goodCount = batches.reduce((sum, b) => sum + b.good, 0);
    return item.packingReady === true || (!openBatch && goodCount === item.quantity);
  }).length;
  const readyPackCount = readyCataloguePackCount + readyCustomPackCount;

  const planAttentionCount = Math.max(pendingOrdersCount, reviewPlans.length > 0 ? 1 : 0) + customItemsNeedingBatch.length;
  const printQcCount = activeJobs.length + activeCustomBatches.length;
  const shipCount = shippingHandover.readyOrders.length + shippingHandover.shippedOrders.length;

  const printerName = (id: string) => {
    const p = data?.printers.find((pr) => pr.id === id);
    return p?.name ?? p?.code ?? 'Máy in';
  };
  const customItemById = (id: string) => customItems.find((i) => i.id === id);

  const STAGES: { id: Exclude<ProductionStage, 'CONFIG'>; step: string; label: string; count: number }[] = [
    { id: 'PLAN', step: '1', label: 'Lên kế hoạch', count: planAttentionCount },
    { id: 'PRINT_QC', step: '2', label: 'Đang in', count: printQcCount },
    { id: 'PACK', step: '3', label: 'Đóng gói', count: readyPackCount },
    { id: 'SHIP', step: '4', label: 'Giao hàng', count: shipCount },
  ];

  const showGoToCreatedBatches =
    (lastSuccess?.action === 'APPROVE' || lastSuccess?.action === 'CUSTOM_APPROVE')
    && stage === 'PLAN';
  const showGoToPacking =
    (lastSuccess?.action === 'QC' || lastSuccess?.action === 'CUSTOM_QC')
    && stage === 'PRINT_QC'
    && readyPackCount > 0;
  const showGoToShipping =
    (lastSuccess?.action === 'READY' || lastSuccess?.action === 'CUSTOM_READY')
    && stage === 'PACK'
    && shipCount > 0;

  return (
    <div className="admin-theme min-h-screen bg-admin-canvas text-admin-text">
      <div className="mx-auto min-h-[70vh] max-w-5xl space-y-5 px-4 pb-24 pt-6 sm:px-8">
        <header className="space-y-2">
          <Link href="/admin" className="inline-block py-1 text-sm text-admin-accent">← Tổng quan</Link>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold sm:text-3xl">Xưởng in</h1>
              <p className="mt-0.5 text-sm text-[#A5ADB8]">
                Gom mẻ in tối ưu · hoàn thiện đơn theo thứ tự đặt trước
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={`${BUTTON} inline-flex items-center gap-2 ${stage === 'CONFIG' ? 'border-[#C8A261] bg-[#C8A261]/10 text-[#E2C18B]' : 'text-[#A5ADB8] hover:text-[#F4F1EA]'}`}
                aria-pressed={stage === 'CONFIG'}
                onClick={() => selectStage(stage === 'CONFIG' ? 'PLAN' : 'CONFIG')}
              >
                {hasMissingConfig && stage !== 'CONFIG' && (
                  <span className="h-2 w-2 rounded-full bg-[#C8A261]" aria-hidden="true" />
                )}
                <span>Cài đặt xưởng</span>
              </button>
              <button type="button" className={BUTTON} disabled={loading || busy} onClick={() => { refresh(); shippingHandover.reload(); }}>
                Làm mới
              </button>
            </div>
          </div>
        </header>

        {busy && (
          <p role="status" className="rounded-lg border border-[#C8A261]/40 bg-[#C8A261]/10 px-4 py-2.5 text-sm text-[#E2C18B]">
            {inFlightAction === 'RUN_AGENT'
              ? 'Đang lập phương án…'
              : inFlightAction === 'APPROVE' || inFlightAction === 'CUSTOM_APPROVE'
                ? 'Đang tạo mẻ in…'
                : 'Đang lưu…'}
          </p>
        )}

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EB4037]/40 bg-[#EB4037]/5 px-4 py-3 text-sm text-[#FFB0A7]">
            <span className="break-words">{error}</span>
            <button type="button" className={BUTTON} disabled={loading || busy} onClick={refresh}>Thử lại</button>
          </div>
        )}

        {notice && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-admin-border bg-admin-surface px-4 py-3 text-sm text-admin-success">
            <span>{notice}</span>
            {showGoToCreatedBatches && (
              <button
                type="button"
                className="min-h-9 rounded-lg border border-[#C8A261] bg-[#C8A261] px-3.5 py-1.5 text-xs font-semibold text-[#0B0B0E] hover:bg-[#B89251]"
                onClick={() => selectStage('PRINT_QC')}
              >
                Sang bước 2. Đang in →
              </button>
            )}
            {showGoToPacking && (
              <button
                type="button"
                className="min-h-9 rounded-lg border border-[#C8A261] bg-[#C8A261] px-3.5 py-1.5 text-xs font-semibold text-[#0B0B0E] hover:bg-[#B89251]"
                onClick={() => selectStage('PACK')}
              >
                Sang bước 3. Đóng gói ({readyPackCount}) →
              </button>
            )}
            {showGoToShipping && (
              <button
                type="button"
                className="min-h-9 rounded-lg border border-[#C8A261] bg-[#C8A261] px-3.5 py-1.5 text-xs font-semibold text-[#0B0B0E] hover:bg-[#B89251]"
                onClick={() => selectStage('SHIP')}
              >
                Sang bước 4. Giao hàng ({shipCount}) →
              </button>
            )}
          </div>
        )}

        {loading && !data && <p role="status" className="py-6 text-sm text-[#A5ADB8]">Đang tải dữ liệu xưởng…</p>}

        {data && (
          <>
            <nav
              aria-label="4 bước xử lý đơn tại xưởng"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {STAGES.map((item) => {
                const isActive = stage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => selectStage(item.id)}
                    className={
                      'flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent '
                      + (isActive
                        ? 'border-[#C8A261] bg-[#C8A261]/12 text-[#F4F1EA]'
                        : 'border-[#27313C] bg-[#111216] text-[#A5ADB8] hover:border-[#3A4756] hover:text-[#F4F1EA]')
                    }
                  >
                    <span className="truncate">
                      <span className={`mr-1.5 font-mono text-xs ${isActive ? 'text-[#C8A261]' : 'text-[#737D89]'}`}>{item.step}.</span>
                      {item.label}
                    </span>
                    <span
                      className={
                        'shrink-0 rounded-md px-2 py-0.5 font-mono text-xs '
                        + (item.count > 0
                          ? isActive
                            ? 'bg-[#C8A261] font-semibold text-[#0B0B0E]'
                            : 'bg-[#EB4037]/20 font-semibold text-[#FFB0A7]'
                          : 'bg-white/[0.04] text-[#737D89]')
                      }
                    >
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </nav>

            {stage === 'PLAN' && (
              <div className="space-y-4">
                <ProductionDecisionInbox
                  role={user!.role}
                  workspace={data}
                  externalSend={(input, msg) => send(input, msg)}
                  externalBusy={busy}
                  inFlightAction={inFlightAction}
                  externalError={error}
                  externalNotice={notice}
                  requestedStart={requestedStart}
                  onRequestedStartChange={setRequestedStart}
                  rejectNote={rejectNote}
                  onRejectNoteChange={setRejectNote}
                  onOpenConfig={() => selectStage('CONFIG')}
                  onViewJobs={() => selectStage('PRINT_QC')}
                />

                {customItemsNeedingBatch.length > 0 && (
                  <section className="space-y-3 rounded-xl border border-admin-border bg-admin-surface p-4 sm:p-5" aria-label="Đơn in theo tệp cần tạo mẻ">
                    <div>
                      <h2 className="text-base font-semibold text-[#F4F1EA]">
                        Đơn in theo tệp riêng ({customItemsNeedingBatch.length})
                      </h2>
                      <p className="mt-0.5 text-xs text-[#A5ADB8]">
                        Mỗi tệp 3D khách gửi được tạo mẻ in riêng.
                      </p>
                    </div>
                    <div className="space-y-3">
                      {customItemsNeedingBatch.map(({ item, missing }) => (
                        <CustomApprovalCard
                          key={item.id}
                          item={item}
                          missing={missing}
                          profiles={data.revisions}
                          serverTime={data.serverTime}
                          send={(input) => send(input, 'Đã tạo mẻ in theo tệp.')}
                          busy={busy}
                          onOpenConfig={() => selectStage('CONFIG')}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {processedPlans.length > 0 && (
                  <details className="rounded-xl border border-[#27313C] px-4">
                    <summary className="cursor-pointer py-3 text-xs text-[#A5ADB8] hover:text-[#F4F1EA]">
                      Lịch sử kế hoạch đã xử lý ({processedPlans.length})
                    </summary>
                    <div className="space-y-2 pb-4">
                      {processedPlans.map((p) => (
                        <PlanCard key={p.id} plan={p} data={data} send={send} busy={busy} canApprove={false} canDecide={false} canDelete={admin} actionError={error} />
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}

            {stage === 'PRINT_QC' && (
              <section className="space-y-4" aria-label="Đang in và kiểm tra">
                {printQcCount === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#27313C] bg-[#111216] p-5">
                    <p className="text-sm text-[#A5ADB8]">Chưa có mẻ nào đang in.</p>
                    <div className="flex flex-wrap gap-2">
                      {planAttentionCount > 0 && (
                        <button type="button" className={`${BUTTON} border-[#C8A261] text-[#E2C18B]`} onClick={() => selectStage('PLAN')}>
                          Sang 1. Lên kế hoạch ({planAttentionCount}) →
                        </button>
                      )}
                      {readyPackCount > 0 && (
                        <button type="button" className={`${BUTTON} border-[#C8A261] text-[#E2C18B]`} onClick={() => selectStage('PACK')}>
                          Sang 3. Đóng gói ({readyPackCount}) →
                        </button>
                      )}
                      {shipCount > 0 && (
                        <button type="button" className={`${BUTTON} border-[#C8A261] text-[#E2C18B]`} onClick={() => selectStage('SHIP')}>
                          Sang 4. Giao hàng ({shipCount}) →
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeJobs.map((j) => (
                      <JobCard
                        key={j.id}
                        job={j}
                        data={data}
                        send={send}
                        busy={busy}
                        operator={admin}
                        operators={data.operators ?? []}
                        onAssign={(step) => setAssignTarget({ kind: 'JOB', job: j, step })}
                      />
                    ))}
                    {activeCustomBatches.map((b) => (
                      <CustomBatchRow
                        key={b.id}
                        batch={b}
                        item={customItemById(b.itemId)}
                        printerName={printerName(b.printerId)}
                        role={user!.role}
                        userId={user!.id}
                        operators={data.operators ?? []}
                        onAssign={(step) => setAssignTarget({ kind: 'CUSTOM_BATCH', batch: b, step })}
                        send={send}
                        busy={busy}
                      />
                    ))}
                  </div>
                )}

                {doneJobs.length + doneCustomBatches.length > 0 && (
                  <details className="rounded-xl border border-[#27313C] px-4">
                    <summary className="cursor-pointer py-3 text-xs text-[#A5ADB8] hover:text-[#F4F1EA]">
                      Mẻ đã xong / lỗi / hủy ({doneJobs.length + doneCustomBatches.length})
                    </summary>
                    <div className="space-y-3 pb-4">
                      {doneJobs.map((j) => (
                        <JobCard key={j.id} job={j} data={data} send={send} busy={busy} operator={admin} operators={data.operators ?? []} />
                      ))}
                      {doneCustomBatches.map((b) => (
                        <CustomBatchRow
                          key={b.id}
                          batch={b}
                          item={customItemById(b.itemId)}
                          printerName={printerName(b.printerId)}
                          role={user!.role}
                          userId={user!.id}
                          operators={data.operators ?? []}
                          send={send}
                          busy={busy}
                        />
                      ))}
                    </div>
                  </details>
                )}
              </section>
            )}

            {stage === 'PACK' && (
              <ProductionPackingSection
                data={data}
                packingItems={packingItems}
                packedItems={packedItems}
                customPackingItems={customPackingItems}
                packedCustomItems={packedCustomItems}
                operator={admin}
                admin={admin}
                busy={busy}
                send={send}
                onAssignPacking={(item) => setAssignTarget({ kind: 'PACKING', item })}
                onAssignCustomPacking={(item) => setAssignTarget({ kind: 'CUSTOM_PACKING', item })}
              />
            )}

            {stage === 'SHIP' && admin && (
              <ShippingHandoverSection
                handover={shippingHandover}
                readyPackCount={readyPackCount}
                printQcCount={printQcCount}
                onOpenPacking={() => selectStage('PACK')}
                onOpenPrintQc={() => selectStage('PRINT_QC')}
              />
            )}

            {stage === 'CONFIG' && (
              <section className="space-y-4 rounded-xl border border-admin-border bg-admin-surface p-4 sm:p-5" aria-label="Cài đặt xưởng">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#27313C] pb-3">
                  <div>
                    <h2 className="text-base font-semibold text-[#F4F1EA]">Cài đặt xưởng</h2>
                    <p className="mt-0.5 text-xs text-[#A5ADB8]">
                      Máy in, vật liệu, thông số sản phẩm và tồn kho.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={`${BUTTON} border-[#C8A261]/50 text-[#E2C18B] hover:border-[#C8A261]`}
                      disabled={loading || busy}
                      onClick={() => void send({ action: 'AUTO_CONFIGURE' }, 'Đã tự thiết lập định mức và cấu hình máy mặc định.')}
                    >
                      Tự thiết lập sản phẩm
                    </button>
                    <button type="button" className={BUTTON} onClick={() => selectStage('PLAN')}>
                      ← Quay lại Lên kế hoạch
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={`${BUTTON} ${configSubTab === 'DATA' ? 'border-[#C8A261] bg-[#C8A261]/10 text-[#F4F1EA]' : 'text-[#A5ADB8]'}`}
                    aria-pressed={configSubTab === 'DATA'}
                    onClick={() => setConfigSubTab('DATA')}
                  >
                    Sản phẩm, định mức & tồn kho
                  </button>
                  <button
                    type="button"
                    className={`${BUTTON} ${configSubTab === 'MACHINES' ? 'border-[#C8A261] bg-[#C8A261]/10 text-[#F4F1EA]' : 'text-[#A5ADB8]'}`}
                    aria-pressed={configSubTab === 'MACHINES'}
                    onClick={() => setConfigSubTab('MACHINES')}
                  >
                    Máy in & thông số
                  </button>
                </div>

                {configSubTab === 'DATA' ? (
                  <ProductionDataConfigPanel data={data} admin={admin} manager={admin} operator={admin} busy={busy} send={send} onOpenEditor={setEditor} />
                ) : (
                  <ProductionMachinesConfigPanel data={data} admin={admin} operator={admin} busy={busy} send={send} onOpenEditor={setEditor} />
                )}
              </section>
            )}

            {assignTarget && (
              <ProductionAssignModal target={assignTarget} data={data} busy={busy} onClose={() => setAssignTarget(null)} send={send} />
            )}

            {editor && (
              <ProductionEditorModal editor={editor} data={data} busy={busy} error={error} onClose={() => { setError(''); setEditor(null); }} onSubmit={formSend} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
