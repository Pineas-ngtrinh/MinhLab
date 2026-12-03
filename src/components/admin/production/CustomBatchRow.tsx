'use client';
// Thẻ mẻ in theo tệp: dùng chung ngôn ngữ & thao tác với mẻ Catalogue, hiển thị rõ máy/vật liệu/người phụ trách và giờ Việt Nam.

import { useState } from 'react';
import Link from 'next/link';
import type { CustomBatch, CustomProductionItem } from '../../../contracts/custom-production';
import { shortOrderNumber } from '../../../lib/format';
import { StatusBadge } from '../ui';
import { BUTTON, Field, INPUT, type Command } from './ProductionForms';
import { formatDuration, orderAdminHref } from './production-plan-helpers';
import { CancelQueuedJob, STATUS } from './ProductionPanels';

const NEXT_BATCH_ACTION: Record<string, { action: string; label: string }> = {
  QUEUED: { action: 'CUSTOM_START', label: 'Bắt đầu in' },
  PRINTING: { action: 'CUSTOM_FINISH', label: 'Đã in xong' },
  POST_PROCESSING: { action: 'CUSTOM_QC_READY', label: 'Làm sạch xong · Kiểm tra' },
};

const STEP_ORDER = ['QUEUED', 'PRINTING', 'POST_PROCESSING', 'QC_PENDING'];
const STEP_LABELS = ['Chờ in', 'Đang in', 'Làm sạch', 'Kiểm tra'];
const SUBTLE_BTN = 'min-h-9 rounded-lg border border-[#27313C] px-3 py-1.5 text-xs text-[#A5ADB8] hover:border-[#C8A261] hover:text-[#F4F1EA] disabled:cursor-not-allowed disabled:opacity-40';

function batchTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'accent' {
  if (status === 'COMPLETED') return 'success';
  if (status === 'FAILED' || status === 'CANCELLED') return 'danger';
  if (status === 'QC_PENDING') return 'warning';
  if (status === 'QUEUED' || status === 'PRINTING' || status === 'POST_PROCESSING') return 'accent';
  return 'neutral';
}

export interface CustomBatchRowProps {
  batch: CustomBatch;
  item?: CustomProductionItem;
  printerName?: string;
  role: string;
  userId: string;
  operators: readonly { id: string; name: string }[];
  onAssign?: (step: 'PRINT' | 'QC') => void;
  send: Command;
  busy: boolean;
}

export function CustomBatchRow({
  batch: b,
  item,
  printerName,
  role,
  userId,
  operators,
  onAssign,
  send,
  busy,
}: CustomBatchRowProps) {
  const [good, setGood] = useState(String(b.quantity));
  const isAdmin = role === 'ADMIN';
  const canOperate = isAdmin || (role === 'WORKSHOP_OPERATOR' && b.assignedOperatorId === userId);
  const canInspect = isAdmin || (role === 'WORKSHOP_OPERATOR' && b.assignedQcId === userId);
  const isTerminal = ['COMPLETED', 'FAILED', 'CANCELLED'].includes(b.status);
  const assigneeName = (id?: string | null) => {
    if (!id) return 'Tự làm';
    return operators.find((op) => op.id === id)?.name ?? 'Nhân viên';
  };
  const action = NEXT_BATCH_ACTION[b.status];
  const currentStepIdx = STEP_ORDER.indexOf(b.status);
  const estMinutes = Math.max(0, (Date.parse(b.finishAt) - Date.parse(b.startAt)) / 60_000);

  return (
    <article className="space-y-3 rounded-xl border border-[#27313C] bg-[#111216] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-[#C8A261]/40 bg-[#C8A261]/10 px-2 py-0.5 text-[11px] font-medium text-[#C8A261]">
            In theo tệp
          </span>
          <h3 className="text-sm font-semibold text-[#F4F1EA]">
            {printerName || `Mẻ #${b.id.slice(0, 6)}`}
          </h3>
          {item && (
            <span className="text-xs font-medium text-[#C8A261]">
              {item.materialCode} · {item.color}
            </span>
          )}
          <span className="text-xs text-[#A5ADB8]">· {b.quantity} sp</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {b.readyToProduce && <StatusBadge tone="success">Sẵn sàng sản xuất</StatusBadge>}
          <StatusBadge tone={batchTone(b.status)}>{STATUS[b.status] ?? 'Trạng thái khác'}</StatusBadge>
        </div>
      </div>

      {!isTerminal && currentStepIdx >= 0 && (
        <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]" aria-label="Tiến độ mẻ in">
          {STEP_LABELS.map((label, idx) => (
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
        {item && (
          <>
            {isAdmin ? (
              <Link href={orderAdminHref(item.orderNumber)} className="font-mono font-semibold text-[#C8A261] underline-offset-2 hover:underline">
                {shortOrderNumber(item.orderNumber)}
              </Link>
            ) : (
              <span className="font-mono font-semibold text-[#C8A261]">{shortOrderNumber(item.orderNumber)}</span>
            )}
            {' · '}
          </>
        )}
        Thời lượng ước tính: <span className="text-[#F4F1EA]">{formatDuration(estMinutes)}</span>
        {(b.good > 0 || b.failed > 0) && ` · ${b.good} đạt, ${b.failed} lỗi`}
        {isAdmin && (b.assignedOperatorId || b.assignedQcId) && (
          <>
            {' · '}In: <span className="text-[#F4F1EA]">{assigneeName(b.assignedOperatorId)}</span>
            {' · '}Kiểm tra: <span className="text-[#F4F1EA]">{assigneeName(b.assignedQcId)}</span>
          </>
        )}
      </p>

      {item?.fileId && (isAdmin || item.canDownloadFile) && (
        <a
          className="inline-block text-xs text-[#C8A261] underline underline-offset-2 hover:text-[#E2C18B]"
          href={`/api/print-files/${item.fileId}`}
        >
          Tải tệp 3D đã duyệt
        </a>
      )}

      {b.status === 'FAILED' && (
        <p className="rounded-lg border border-[#EB4037]/30 bg-[#EB4037]/5 px-3 py-2 text-xs text-[#FFB0A7]">
          Mẻ in theo tệp có sản phẩm lỗi khi kiểm tra chất lượng. Phần còn thiếu đã quay về bước 1. Xếp lịch in để tạo mẻ in bù.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          {canOperate && action && (
            <button
              type="button"
              className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
              disabled={busy}
              onClick={() => void send({ action: action.action, id: b.id })}
            >
              {action.label}
            </button>
          )}
          {canInspect && b.status === 'QC_PENDING' && (
            <button
              type="button"
              className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
              disabled={busy}
              onClick={() => void send({ action: 'CUSTOM_QC', id: b.id, good: b.quantity, failed: 0 })}
            >
              Đạt tất cả ({b.quantity} sp)
            </button>
          )}
        </div>
        {isAdmin && onAssign && !isTerminal && operators.length > 0 && (
          <details className="text-xs text-[#A5ADB8]">
            <summary className="cursor-pointer py-1 hover:text-[#F4F1EA]">
              {b.assignedOperatorId || b.assignedQcId ? 'Đổi người phụ trách' : 'Giao nhân viên (tùy chọn)'}
            </summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {['QUEUED', 'PRINTING', 'POST_PROCESSING'].includes(b.status) && (
                <button type="button" className={SUBTLE_BTN} disabled={busy} onClick={() => onAssign('PRINT')}>
                  Giao chạy máy
                </button>
              )}
              <button type="button" className={SUBTLE_BTN} disabled={busy} onClick={() => onAssign('QC')}>
                Giao kiểm tra
              </button>
            </div>
          </details>
        )}
      </div>

      {canInspect && b.status === 'QC_PENDING' && (
        <details className="text-xs text-[#A5ADB8]">
          <summary className="cursor-pointer py-1 hover:text-[#F4F1EA]">Có sản phẩm lỗi? Nhập số lượng đạt cụ thể</summary>
          <form
            className="mt-2.5 space-y-3 rounded-lg border border-[#27313C] bg-[#0B0F14] p-3"
            onSubmit={(e) => {
              e.preventDefault();
              const passed = Number(good);
              void send({ action: 'CUSTOM_QC', id: b.id, good: passed, failed: b.quantity - passed });
            }}
          >
            <Field label={`Số lượng đạt kiểm tra (tối đa ${b.quantity})`}>
              <input
                className={INPUT}
                type="number"
                min="0"
                max={b.quantity}
                step="1"
                required
                value={good}
                onChange={(e) => setGood(e.target.value)}
              />
            </Field>
            <button type="submit" className={BUTTON} disabled={busy}>
              Lưu kết quả kiểm tra
            </button>
          </form>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#737D89]">
        {canOperate && b.status === 'PRINTING' && (
          <button
            type="button"
            className="py-0.5 text-[#FFB0A7]/80 hover:text-[#FFB0A7] disabled:opacity-40"
            disabled={busy}
            onClick={() => void send({ action: 'CUSTOM_FAIL', id: b.id })}
          >
            Báo mẻ lỗi
          </button>
        )}
        {isAdmin && b.status === 'QUEUED' && <CancelQueuedJob id={b.id} send={send} busy={busy} custom />}
      </div>
    </article>
  );
}
