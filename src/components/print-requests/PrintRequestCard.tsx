'use client';
// Thẻ hiển thị 1 phiếu yêu cầu in 3D: xem 3D, tải tệp, đo thủ công, ghi chú kỹ thuật, báo giá, giao việc và chấp nhận báo giá.

import Link from 'next/link';
import { useCallback, useState, useSyncExternalStore } from 'react';
import type { PrintRequestView, PrintRequestWorkspace } from '../../contracts/print-requests';
import { quoteIsWithinDeadline } from '../../domain/print-requests/quote-policy';
import { formatVND } from '../../lib/format';
import { AssignWorkDialog } from '../admin/production/AssignWorkDialog';
import { BUTTON, Field, INPUT } from '../admin/production/ProductionForms';
import {
  PRINT_REQUEST_STATUS_LABELS,
  describePrintFileStatus,
  formatPrintRequestDate,
} from './print-request-labels';
import { PrintQuoteForm } from './PrintQuoteForm';
import { PrivatePrintFilePreview } from './PrivatePrintFilePreview';
import { RequestRetention } from './RequestRetention';

function useQuoteWithinDeadline(validUntil?: string) {
  const subscribe = useCallback((notify: () => void) => {
    if (!validUntil) return () => {};
    let timer: number;
    const schedule = () => {
      const remaining = Date.parse(validUntil) - Date.now();
      if (remaining > 0) timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647));
      else notify();
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [validUntil]);

  return useSyncExternalStore(
    subscribe,
    () => Boolean(validUntil && quoteIsWithinDeadline(validUntil, Date.now())),
    () => false,
  );
}

export interface PrintRequestCardProps {
  request: PrintRequestView;
  workspace: PrintRequestWorkspace;
  role: string;
  userId: string;
  send: (v: unknown) => Promise<boolean>;
  busy: boolean;
  onRevise: () => void;
}

export function PrintRequestCard({
  request: r,
  workspace,
  role,
  userId,
  send,
  busy,
  onRevise,
}: PrintRequestCardProps) {
  const [note, setNote] = useState('');
  const [findings, setFindings] = useState(r.technicalFindings ?? '');
  const [flagProblem, setFlagProblem] = useState(r.technicalFlag === true);
  const [showAssign, setShowAssign] = useState(false);
  const [showQuote, setShowQuote] = useState(false);
  const [showReject, setShowReject] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isAdmin = role === 'ADMIN';
  const isAssignedOperator = role === 'WORKSHOP_OPERATOR' && r.assignedReviewerId === userId;
  const canTechnicalReview = isAdmin || isAssignedOperator;
  const reviewerName = r.assignedReviewerId
    ? (workspace.reviewers.find((u) => u.id === r.assignedReviewerId)?.name ?? 'Nhân viên được giao')
    : 'Chủ shop tự xử lý';
  const converted = r.closedReason === 'CONVERTED' || r.quotes.some((q) => q.orderNumber);
  const isClosed = ['CLOSED', 'REJECTED'].includes(r.status);
  const latest = r.quotes[0];
  const withinDeadline = useQuoteWithinDeadline(latest?.status === 'SENT' ? latest.validUntil : undefined);
  // Khách chỉ thấy nút quyết định khi báo giá mới nhất còn hạn và khớp bản phiếu hiện tại.
  const canDecide = role === 'CUSTOMER' && latest?.status === 'SENT' && withinDeadline && latest.requestRevision === r.revision && !isClosed;
  const fileInfo = r.file ? describePrintFileStatus(r.file) : null;

  return (
    <article className="space-y-4 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono text-sm font-semibold text-[#F4F1EA]">{r.number}</h2>
          <span className="rounded-full bg-[#C8A261]/15 px-2.5 py-0.5 text-xs font-medium text-[#C8A261]">
            {converted ? 'Đã chuyển đơn' : PRINT_REQUEST_STATUS_LABELS[r.status] ?? r.status}
          </span>
        </div>
        {isAdmin && !converted && (
          confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#FFB0A7]">Ẩn phiếu này?</span>
              <button
                type="button"
                className="rounded-lg bg-[#EB4037] px-3 py-1.5 text-xs font-semibold text-white"
                disabled={busy}
                onClick={() => void send({ action: 'ARCHIVE', id: r.id, revision: r.revision, note: note.trim() || 'Phiếu lỗi / không in nữa.' })}
              >
                Xác nhận xóa
              </button>
              <button type="button" className="rounded-lg border border-[#27313C] px-2.5 py-1.5 text-xs text-[#A5ADB8]" onClick={() => setConfirmDelete(false)}>
                Hủy
              </button>
            </div>
          ) : (
            <button type="button" className="rounded-lg border border-[#EB4037]/40 px-3 py-1.5 text-xs font-medium text-[#FFB0A7] hover:bg-[#EB4037]/10" disabled={busy} onClick={() => setConfirmDelete(true)}>
              Xóa phiếu
            </button>
          )
        )}
      </div>

      <div className="space-y-1 text-sm">
        <p className="text-[#F4F1EA]">
          <strong>{r.quantity} bản</strong> · {r.requested.technology === 'RESIN' ? 'Resin (SLA)' : 'FDM'} · {r.requested.material} · {r.requested.color}
        </p>
        {r.requested.purpose && <p className="text-xs text-[#A5ADB8]">{r.requested.purpose}</p>}
        {r.note && <p className="text-xs text-[#A5ADB8]">Ghi chú: {r.note}</p>}
        {r.contact?.name && (
          <p className="text-xs text-[#A5ADB8]">
            Liên hệ: {r.contact.name} · Zalo/SĐT: {r.contact.buyerPhone || r.contact.phone} · {[r.contact.address, r.contact.wardName, r.contact.provinceName].filter(Boolean).join(', ')}
          </p>
        )}
        {isAdmin && (
          <p className="text-xs text-[#A5ADB8]">
            Thẩm định kỹ thuật: <span className="text-[#F4F1EA]">{reviewerName}</span>
          </p>
        )}
      </div>

      {r.file && fileInfo ? (
        <div className="space-y-2 rounded-lg border border-[#27313C] bg-[#0B0F14] p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="break-all font-medium text-[#F4F1EA]">{r.file.originalFilename ?? 'Tệp 3D'}</span>
            <span className={`text-xs ${fileInfo.tone === 'error' ? 'text-[#FFB0A7]' : fileInfo.tone === 'warn' ? 'text-[#C8A261]' : 'text-emerald-400'}`}>
              {fileInfo.label}
            </span>
          </div>
          {r.file.analysis && (
            <p className="text-xs text-[#A5ADB8]">
              Kích thước: {r.file.analysis.bboxMm.w.toFixed(1)} × {r.file.analysis.bboxMm.d.toFixed(1)} × {r.file.analysis.bboxMm.h.toFixed(1)} mm
            </p>
          )}
          {fileInfo.nextAction && <p className="text-xs text-[#A5ADB8]">{fileInfo.nextAction}</p>}
          {r.file.availability !== 'PURGED' && (role === 'CUSTOMER' || canTechnicalReview) && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <PrivatePrintFilePreview fileId={r.file.id} filename={r.file.originalFilename ?? 'model.stl'} scanStatus={r.file.scanStatus} analysisStatus={r.file.analysisStatus} />
              {r.file.scanStatus === 'CLEAN' && (
                <a className="inline-flex min-h-11 items-center rounded-lg border border-[#27313C] px-3 py-2 text-xs text-[#C8A261] hover:border-[#C8A261]" href={`/api/print-files/${r.file.id}`}>
                  Tải file gốc
                </a>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-[#C8A261]">Chưa có tệp 3D — cần bổ sung tệp trước khi báo giá.</p>
      )}

      {r.issue && <p className="rounded-lg border border-[#EB4037]/30 bg-[#EB4037]/5 p-2.5 text-xs text-[#FFB0A7]">Phản hồi từ xưởng: {r.issue}</p>}

      {canTechnicalReview && r.technicalFindings && (
        <div className={`rounded-lg border p-2.5 text-xs ${r.technicalFlag ? 'border-[#EB4037]/40 bg-[#EB4037]/10 text-[#FFB0A7]' : 'border-[#27313C] bg-[#0B0F14] text-[#A5ADB8]'}`}>
          <span className="font-semibold text-[#F4F1EA]">
            {r.technicalFlag ? 'Cảnh báo kỹ thuật: ' : 'Ghi chú thẩm định kỹ thuật: '}
          </span>
          <span className="whitespace-pre-wrap">{r.technicalFindings}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {role === 'CUSTOMER' && !isClosed && (
          <button className={BUTTON} onClick={onRevise}>Cập nhật tệp / yêu cầu</button>
        )}
        {isAdmin && !isClosed && (
          <>
            <button className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`} onClick={() => { setShowQuote(!showQuote); setShowReject(false); }}>
              {showQuote ? 'Đóng form báo giá' : 'Soạn báo giá'}
            </button>
            <button className={BUTTON} onClick={() => { setShowReject(!showReject); setShowQuote(false); }}>
              {showReject ? 'Đóng' : 'Từ chối / Yêu cầu sửa'}
            </button>
            <button type="button" className={BUTTON} disabled={busy} onClick={() => setShowAssign(true)}>Giao việc</button>
          </>
        )}
      </div>

      {canTechnicalReview && !isClosed && r.file?.scanStatus === 'CLEAN' && r.file.analysisStatus === 'MANUAL_REVIEW' && (
        <form
          className="space-y-3 rounded-lg border border-[#27313C] bg-[#0B0F14] p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void send({
              action: 'FILE_MANUAL_ANALYSIS',
              id: r.id,
              revision: r.revision,
              input: { w: Number(f.get('w')), d: Number(f.get('d')), h: Number(f.get('h')), evidenceCode: `MEAS-${r.number.replace(/[^A-Za-z0-9_-]/g, '')}` },
            });
          }}
        >
          <p className="text-sm font-medium">Nhập kích thước đo từ file OBJ/STEP</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="X (mm)"><input className={INPUT} name="w" type="number" min="0.001" step="0.001" required /></Field>
            <Field label="Y (mm)"><input className={INPUT} name="d" type="number" min="0.001" step="0.001" required /></Field>
            <Field label="Z (mm)"><input className={INPUT} name="h" type="number" min="0.001" step="0.001" required /></Field>
          </div>
          <button className={BUTTON} disabled={busy}>Lưu kích thước</button>
        </form>
      )}

      {isAssignedOperator && !isClosed && (
        <form
          className="space-y-3 rounded-lg border border-[#27313C] bg-[#0B0F14] p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!findings.trim()) return;
            void send({ action: 'TECHNICAL_FINDING', id: r.id, revision: r.revision, findings: findings.trim(), flagProblem });
          }}
        >
          <Field label="Ghi chú thẩm định kỹ thuật gửi chủ shop (không phát hành báo giá)">
            <textarea className={INPUT} rows={2} maxLength={2000} value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="VD: Lưới kín, cần support phần tay, ước tính 45g PLA / 3.5 giờ in..." />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#A5ADB8]">
            <input type="checkbox" checked={flagProblem} onChange={(e) => setFlagProblem(e.target.checked)} />
            Đánh dấu tệp có vấn đề kỹ thuật cần chủ shop xử lý
          </label>
          <button type="submit" className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`} disabled={busy || !findings.trim()}>
            Lưu ghi chú thẩm định
          </button>
        </form>
      )}

      {isAdmin && showReject && !isClosed && (
        <div className="space-y-3 rounded-lg border border-[#27313C] bg-[#0B0F14] p-3">
          <Field label="Lý do (VD: File lỗi lưới, thành mỏng không in được...)">
            <textarea className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Nhập lý do ngắn gọn..." />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button className={BUTTON} disabled={busy || !note.trim()} onClick={() => void send({ action: 'NEEDS_REVISION', id: r.id, revision: r.revision, note })}>Yêu cầu khách gửi lại file</button>
            <button className={`${BUTTON} border-[#EB4037]/50 text-[#FFB0A7]`} disabled={busy || !note.trim()} onClick={() => void send({ action: 'REJECTED', id: r.id, revision: r.revision, note })}>Từ chối không nhận in</button>
          </div>
        </div>
      )}

      {isAdmin && showQuote && !isClosed && <PrintQuoteForm request={r} materials={workspace.materials} send={send} busy={busy} />}

      {latest && (
        <section className="space-y-3 rounded-xl border border-[#C8A261]/30 bg-[#0B0B0E] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-[#F4F1EA]">Báo giá #{latest.revision} · {formatVND(latest.total)}</h3>
            <span className="text-xs text-[#C8A261]">
              {latest.status === 'CONVERTED' ? 'Đã tạo đơn' : latest.status === 'EXPIRED' || (latest.status === 'SENT' && !withinDeadline) ? 'Hết hạn' : latest.status === 'SENT' ? 'Chờ bạn xác nhận' : 'Đã đóng'}
            </span>
          </div>
          <p className="text-xs text-[#A5ADB8]">
            {latest.spec.material} · {latest.spec.color} · {latest.quantity} bản ({formatVND(latest.unitPrice)}/bản + ship {formatVND(latest.shipping)}) · Xong dự kiến {formatPrintRequestDate(latest.promisedFinishAt)}
          </p>
          {latest.terms && <p className="text-xs text-[#A5ADB8]">{latest.terms}</p>}
          {latest.orderNumber ? (
            <Link
              className="inline-block text-sm font-medium text-[#C8A261] underline"
              href={role === 'CUSTOMER' ? `/theo-doi-don?order=${encodeURIComponent(latest.orderNumber)}` : isAdmin ? '/admin' : '/admin/san-xuat'}
            >
              Mở đơn hàng {latest.orderNumber} →
            </Link>
          ) : canDecide && (
            <div className="space-y-3 pt-1">
              <button className={`${BUTTON} bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`} disabled={busy} onClick={() => void send({ action: 'ACCEPT', id: r.id, revision: r.revision, quoteId: latest.id, termsHash: latest.termsHash })}>
                Đồng ý báo giá & đặt in ngay
              </button>
              <details className="text-xs text-[#A5ADB8]">
                <summary className="cursor-pointer py-1">Chưa đồng ý / muốn đổi thông số?</summary>
                <div className="mt-2 space-y-2">
                  <textarea className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Ghi nội dung muốn chỉnh sửa..." />
                  <button className={BUTTON} disabled={busy || !note.trim()} onClick={() => void send({ action: 'DECLINE', id: r.id, revision: r.revision, quoteId: latest.id, note })}>Gửi phản hồi lại xưởng</button>
                </div>
              </details>
            </div>
          )}
        </section>
      )}

      {(role === 'CUSTOMER' || isAdmin) && (
        <details className="border-t border-[#27313C] pt-2 text-xs text-[#A5ADB8]">
          <summary className="cursor-pointer py-1">Tùy chọn nâng cao (lưu file)</summary>
          <div className="mt-3 space-y-4">
            <RequestRetention key={`${r.revision}:${(r.fileHolds ?? []).map((h) => h.id).join(',')}`} request={r} role={role} busy={busy} send={async (v) => { await send(v); }} />
          </div>
        </details>
      )}

      {isAdmin && showAssign && !isClosed && (
        <AssignWorkDialog
          taskLabel={`Phiếu ${r.number}`}
          stepLabel="Thẩm định kỹ thuật tệp 3D"
          currentAssigneeId={r.assignedReviewerId ?? null}
          operators={workspace.reviewers}
          busy={busy}
          onClose={() => setShowAssign(false)}
          onSubmit={(assigneeId, reason) => send({
            action: 'ASSIGN',
            id: r.id,
            revision: r.revision,
            expectedAssignmentVersion: r.assignmentVersion,
            reviewerId: assigneeId,
            note: reason || (assigneeId ? 'Giao thẩm định kỹ thuật' : 'Chủ shop nhận lại xử lý'),
          })}
        />
      )}
    </article>
  );
}
