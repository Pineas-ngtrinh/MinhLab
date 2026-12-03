'use client';
// Bàn làm việc theo dõi phiếu in 3D và báo giá (tối giản cho cả khách hàng, quản trị viên và nhân viên được giao).

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { PrintRequestView } from '../../contracts/print-requests';
import { BUTTON } from '../admin/production/ProductionForms';
import { ListPagination } from '../common/ListPagination';
import { ModalDialog } from '../common/ModalDialog';
import { PRINT_REQUEST_STATUS_LABELS } from './print-request-labels';
import { PrintRequestCard } from './PrintRequestCard';
import { RequestSubmissionForm } from './RequestSubmissionForm';
import { usePrintRequests } from './usePrintRequests';

// Giữ export công khai để không làm gãy các unit test đang nhập từ PrintRequestsWorkspace.
export { describePrintFileStatus } from './print-request-labels';

export function PrintRequestsWorkspace() {
  const { user, isAuthReady } = useAuth();
  const [edit, setEdit] = useState<{ request?: PrintRequestView } | null>(null);
  const allowed = !!user && ['CUSTOMER', 'WORKSHOP_OPERATOR', 'ADMIN'].includes(user.role);

  const {
    data,
    error,
    notice,
    loading,
    busy,
    filter,
    changeFilter,
    changePage,
    refresh,
    reloadQuiet,
    send,
  } = usePrintRequests({ userId: user?.id, isAuthReady, allowed });

  if (!isAuthReady) return <p role="status" className="p-8 text-sm">Đang kiểm tra phiên…</p>;
  if (!allowed) {
    return (
      <div className="space-y-4 p-8">
        <h1 className="text-xl">Yêu cầu in theo file</h1>
        <p className="text-sm text-[#A5ADB8]">Đăng nhập để gửi file 3D và xem báo giá từ xưởng.</p>
        <Link className="text-[#C8A261] underline" href="/dang-nhap">Đăng nhập</Link>
      </div>
    );
  }

  const rows = data?.requests ?? [];

  return (
    <div className="mx-auto min-h-[70vh] max-w-5xl space-y-5 px-4 pb-24 pt-6 text-[#F4F1EA] sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link className="inline-block py-1 text-sm text-[#C8A261]" href={user!.role === 'CUSTOMER' ? '/tai-khoan' : '/admin'}>
            ← {user!.role === 'CUSTOMER' ? 'Tài khoản' : user!.role === 'WORKSHOP_OPERATOR' ? 'Việc của tôi' : 'Tổng quan'}
          </Link>
          <h1 className="text-2xl font-semibold sm:text-3xl">Yêu cầu in & báo giá</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Lọc trạng thái phiếu"
            className="min-h-11 rounded-lg border border-[#27313C] bg-[#111216] px-3 text-sm text-[#F4F1EA]"
            value={filter}
            onChange={(e) => changeFilter(e.target.value)}
          >
            <option value="ALL">Tất cả trạng thái</option>
            {Object.entries(PRINT_REQUEST_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className={BUTTON} onClick={refresh}>Tải lại</button>
          {user!.role === 'CUSTOMER' && (
            <button className={`${BUTTON} bg-[#EB4037] font-semibold text-white`} onClick={() => setEdit({})}>
              Gửi file in mới
            </button>
          )}
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg border border-[#EB4037]/40 p-3 text-sm text-[#FFB0A7]">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-[#27313C] bg-[#111216] p-3 text-sm text-[#C8A261]">{notice}</p>}

      {loading ? (
        <p role="status" className="py-8 text-sm text-[#A5ADB8]">Đang tải phiếu…</p>
      ) : rows.length === 0 ? (
        <p role="status" className="py-8 text-sm text-[#A5ADB8]">
          {user!.role === 'WORKSHOP_OPERATOR' ? 'Bạn chưa có việc được giao.' : 'Chưa có phiếu yêu cầu nào.'}
        </p>
      ) : (
        <div className="space-y-4">
          {data && rows.map((r) => (
            <PrintRequestCard
              key={r.id}
              request={r}
              workspace={data}
              role={user!.role}
              userId={user!.id}
              send={send}
              busy={busy}
              onRevise={() => setEdit({ request: r })}
            />
          ))}
        </div>
      )}

      {data && <ListPagination pagination={data.pagination} isLoading={loading} onPageChange={changePage} />}

      {edit && (
        <ModalDialog title="Gửi yêu cầu in" onDismiss={() => setEdit(null)} className="items-start p-4 sm:p-8">
          <div className="my-auto w-full max-w-2xl min-w-0 rounded-xl border border-[#27313C] bg-[#08090C] p-5 sm:p-8">
            <button className={BUTTON} onClick={() => setEdit(null)}>Đóng</button>
            <RequestSubmissionForm existing={edit.request} onSaved={() => { setEdit(null); reloadQuiet(); }} />
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
