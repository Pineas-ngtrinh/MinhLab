'use client';
// Hiển thị việc Admin giao cho người đang đăng nhập.

import type { PrintRequestWorkspace } from '../../../contracts/print-requests';
import type { ProductionWorkspace } from '../../../contracts/production';
import { ListPagination } from '../../common/ListPagination';
import { BUTTON } from '../production/ProductionForms';
import { JobCard } from '../production/ProductionPanels';
import { AssignedCustomPrintCard, AssignedCustomQcCard } from './AssignedCustomBatchCards';
import { AssignedPackingList } from './AssignedPackingList';
import { AssignedRequestCard } from './AssignedRequestCard';
import { sanitizeAssignedRequests, useMyTasks } from './useMyTasks';

export interface MyTasksWorkspaceProps {
  userId: string;
  initialProduction?: ProductionWorkspace | null;
  initialRequests?: PrintRequestWorkspace | null;
}

export function MyTasksWorkspace({
  userId,
  initialProduction = null,
  initialRequests = null,
}: MyTasksWorkspaceProps) {
  // Hook lo tải dữ liệu và gửi thao tác; component này chia việc thành từng nhóm.
  const {
    production,
    requests,
    loading,
    requestsLoading,
    busy,
    error,
    requestsError,
    notice,
    refresh,
    changeRequestPage,
    retryRequests,
    sendProduction,
    sendRequest,
  } = useMyTasks({
    userId,
    initialProduction,
    initialRequests,
  });

  // Lọc lại theo người được giao để không trộn việc của nhân viên khác.
  const assignedRequests = sanitizeAssignedRequests(requests?.requests ?? [], userId);
  const requestsTotal = requests?.pagination.total ?? assignedRequests.length;

  // Việc từ đơn sản phẩm có sẵn trong danh mục.
  const printJobs = (production?.jobs ?? []).filter((j) => j.assignedOperatorId === userId && ['QUEUED', 'PRINTING', 'POST_PROCESSING'].includes(j.status));
  const qcJobs = (production?.jobs ?? []).filter((j) => j.assignedQcId === userId && ['QUEUED', 'PRINTING', 'POST_PROCESSING', 'QC_PENDING'].includes(j.status));
  const packingItems = (production?.items ?? []).filter((i) => i.assignedPackerId === userId && !i.dispatchReadyAt);

  // Việc từ đơn in theo file của khách.
  const customPrintBatches = (production?.custom.batches ?? []).filter((b) => b.assignedOperatorId === userId && ['QUEUED', 'PRINTING', 'POST_PROCESSING'].includes(b.status));
  const customQcBatches = (production?.custom.batches ?? []).filter((b) => b.assignedQcId === userId && ['QUEUED', 'PRINTING', 'POST_PROCESSING', 'QC_PENDING'].includes(b.status));
  const customPackingItems = (production?.custom.items ?? []).filter((i) => i.assignedPackerId === userId && !i.readyAt);

  // Chỉ báo hết việc sau khi tải xong cả phiếu thẩm định và dữ liệu sản xuất.
  const showRequestsSection = assignedRequests.length > 0 || requestsTotal > 0 || requestsLoading || Boolean(requestsError);
  const totalTasks =
    Math.max(assignedRequests.length, requestsTotal) + printJobs.length + qcJobs.length + packingItems.length
    + customPrintBatches.length + customQcBatches.length + customPackingItems.length;

  const customItemById = (id: string) => production?.custom.items.find((i) => i.id === id);
  const printerName = (id: string) => {
    const printer = production?.printers.find((p) => p.id === id);
    return printer?.name ?? printer?.code ?? 'Máy in';
  };

  return (
    <section className="space-y-6" aria-label="Việc của tôi">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-admin-border pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-admin-text">Việc của tôi</h1>
          <p className="mt-1 text-sm text-admin-muted">
            Các công đoạn thẩm định kỹ thuật, chạy máy in, kiểm tra chất lượng và đóng gói được giao cho bạn.
          </p>
        </div>
        <button type="button" className={BUTTON} disabled={loading || requestsLoading || busy} onClick={refresh}>
          Làm mới
        </button>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EB4037]/40 bg-[#EB4037]/5 px-4 py-3 text-sm text-[#FFB0A7]">
          <span>{error}</span>
          <button type="button" className={BUTTON} disabled={loading || busy} onClick={refresh}>
            Thử lại
          </button>
        </div>
      )}
      {notice && <p role="status" className="rounded-lg border border-admin-border bg-admin-surface px-4 py-3 text-sm text-admin-success">{notice}</p>}

      {loading && !production && !showRequestsSection ? (
        <p role="status" className="py-8 text-sm text-[#A5ADB8]">Đang tải việc được giao…</p>
      ) : !loading && !requestsLoading && !error && !requestsError && totalTasks === 0 ? (
        <div className="rounded-xl border border-admin-border bg-admin-surface px-6 py-10 text-center">
          <p className="text-base font-medium text-admin-text">Bạn chưa có việc được giao.</p>
          <p className="mt-1 text-sm text-admin-muted">
            Khi quản trị viên giao phiếu thẩm định, mẻ in, bước QC hoặc đóng gói, công việc sẽ hiện ngay tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {showRequestsSection && (
            <section className="space-y-3" aria-label="Thẩm định tệp được giao">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-[#C8A261]">
                  Thẩm định tệp kỹ thuật ({requestsTotal})
                </h2>
                {requestsLoading && (
                  <span role="status" className="text-xs text-[#A5ADB8]">Đang tải phiếu thẩm định…</span>
                )}
              </div>

              {requestsError && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EB4037]/40 bg-[#EB4037]/5 px-4 py-3 text-sm text-[#FFB0A7]">
                  <span>{requestsError}</span>
                  <button type="button" className={BUTTON} disabled={requestsLoading || busy} onClick={retryRequests}>
                    Thử lại
                  </button>
                </div>
              )}

              {assignedRequests.map((r) => (
                <AssignedRequestCard key={r.id} request={r} busy={busy} onSendRequest={sendRequest} />
              ))}

              {requests && requests.pagination.totalPages > 1 && (
                <ListPagination
                  variant="admin"
                  pagination={requests.pagination}
                  isLoading={requestsLoading || busy}
                  onPageChange={changeRequestPage}
                />
              )}
            </section>
          )}

          {printJobs.length > 0 && production && (
            <section className="space-y-3" aria-label="Mẻ in được giao">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[#C8A261]">
                Chạy máy in · Catalogue ({printJobs.length})
              </h2>
              {printJobs.map((j) => (
                <JobCard key={j.id} job={j} data={production} send={sendProduction} busy={busy} canOperate canInspect={false} canCancel={false} />
              ))}
            </section>
          )}

          {customPrintBatches.length > 0 && (
            <section className="space-y-3" aria-label="Mẻ in theo tệp được giao">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[#C8A261]">
                Chạy máy in · Tệp riêng ({customPrintBatches.length})
              </h2>
              {customPrintBatches.map((b) => (
                <AssignedCustomPrintCard
                  key={b.id}
                  batch={b}
                  item={customItemById(b.itemId)}
                  printerName={printerName(b.printerId)}
                  busy={busy}
                  onSendProduction={sendProduction}
                />
              ))}
            </section>
          )}

          {(qcJobs.length > 0 || customQcBatches.length > 0) && production && (
            <section className="space-y-3" aria-label="Kiểm tra chất lượng được giao">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[#C8A261]">
                Kiểm tra chất lượng · QC ({qcJobs.length + customQcBatches.length})
              </h2>
              {qcJobs.map((j) => (
                <JobCard key={j.id} job={j} data={production} send={sendProduction} busy={busy} canOperate={false} canInspect canCancel={false} />
              ))}
              {customQcBatches.map((b) => (
                <AssignedCustomQcCard
                  key={b.id}
                  batch={b}
                  item={customItemById(b.itemId)}
                  busy={busy}
                  onSendProduction={sendProduction}
                />
              ))}
            </section>
          )}

          {(packingItems.length > 0 || customPackingItems.length > 0) && production && (
            <AssignedPackingList
              items={packingItems}
              customItems={customPackingItems}
              variants={production.variants}
              busy={busy}
              onSendProduction={sendProduction}
            />
          )}
        </div>
      )}
    </section>
  );
}
