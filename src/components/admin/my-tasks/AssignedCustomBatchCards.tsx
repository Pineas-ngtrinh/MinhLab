'use client';
// Thẻ chạy máy in và kiểm tra chất lượng (QC) cho mẻ in theo tệp riêng được giao cho nhân viên.

import { useState } from 'react';
import type { CustomBatch, CustomProductionItem } from '../../../contracts/custom-production';
import { shortOrderNumber } from '../../../lib/format';
import { BUTTON, Field, INPUT } from '../production/ProductionForms';
import { STATUS } from '../production/ProductionPanels';
import { StatusBadge } from '../ui';

const NEXT_CUSTOM_ACTION: Record<string, { action: string; label: string }> = {
  QUEUED: { action: 'CUSTOM_START', label: 'Bắt đầu in' },
  PRINTING: { action: 'CUSTOM_FINISH', label: 'Hoàn tất in' },
  POST_PROCESSING: { action: 'CUSTOM_QC_READY', label: 'Xong hậu xử lý · chuyển QC' },
};

export interface AssignedCustomPrintCardProps {
  batch: CustomBatch;
  item?: CustomProductionItem;
  printerName: string;
  busy: boolean;
  onSendProduction: (input: unknown) => Promise<boolean>;
}

export function AssignedCustomPrintCard({ batch: b, item, printerName, busy, onSendProduction }: AssignedCustomPrintCardProps) {
  const next = NEXT_CUSTOM_ACTION[b.status];

  return (
    <article className="space-y-3 rounded-xl border border-[#27313C] bg-[#111216] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#F4F1EA]">
          Mẻ riêng #{b.id.slice(0, 6)} · {item ? shortOrderNumber(item.orderNumber) : b.itemId.slice(0, 8)} · {printerName}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {b.readyToProduce && <StatusBadge tone="success">Sẵn sàng sản xuất</StatusBadge>}
          <StatusBadge tone="accent">{STATUS[b.status] ?? b.status}</StatusBadge>
        </div>
      </div>

      {item && (
        <p className="text-xs text-[#A5ADB8]">
          {b.quantity} bản · {item.materialCode} · {item.color} · {item.length} × {item.width} × {item.height} mm
        </p>
      )}

      {item?.canDownloadFile && item.fileId && (
        <a className="inline-block text-xs font-medium text-[#C8A261] underline" href={`/api/print-files/${item.fileId}`}>
          Tải tệp 3D đã duyệt
        </a>
      )}

      <div className="flex flex-wrap gap-2">
        {next && (
          <button
            type="button"
            className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
            disabled={busy}
            onClick={() => void onSendProduction({ action: next.action, id: b.id })}
          >
            {next.label}
          </button>
        )}
        {b.status === 'PRINTING' && (
          <button
            type="button"
            className={BUTTON}
            disabled={busy}
            onClick={() => void onSendProduction({ action: 'CUSTOM_FAIL', id: b.id })}
          >
            Báo mẻ lỗi
          </button>
        )}
      </div>
    </article>
  );
}

export interface AssignedCustomQcCardProps {
  batch: CustomBatch;
  item?: CustomProductionItem;
  busy: boolean;
  onSendProduction: (input: unknown) => Promise<boolean>;
}

export function AssignedCustomQcCard({ batch: b, item, busy, onSendProduction }: AssignedCustomQcCardProps) {
  const [goodVal, setGoodVal] = useState(String(b.quantity));

  const readyForQc = b.status === 'QC_PENDING';

  return (
    <article className="space-y-3 rounded-xl border border-[#27313C] bg-[#111216] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#F4F1EA]">
          Kiểm tra mẻ riêng #{b.id.slice(0, 6)} · {item ? shortOrderNumber(item.orderNumber) : b.itemId.slice(0, 8)} · {b.quantity} bản
        </h3>
        <StatusBadge tone={readyForQc ? 'warning' : 'accent'}>
          {readyForQc ? 'Chờ kiểm tra chất lượng' : (STATUS[b.status] ?? 'Đang in')}
        </StatusBadge>
      </div>

      {item && (
        <p className="text-xs text-[#A5ADB8]">
          {item.materialCode} · {item.color} · {item.length} × {item.width} × {item.height} mm
        </p>
      )}

      {item?.canDownloadFile && item.fileId && (
        <a className="inline-block text-xs font-medium text-[#C8A261] underline" href={`/api/print-files/${item.fileId}`}>
          Tải tệp 3D đối chiếu QC
        </a>
      )}

      {!readyForQc ? (
        <p className="text-xs text-[#C8A261]">Đã giao kiểm tra cho bạn · chờ in xong để kiểm tra.</p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const passed = Number(goodVal);
            void onSendProduction({ action: 'CUSTOM_QC', id: b.id, good: passed, failed: b.quantity - passed });
          }}
        >
          <Field label={`Số bản đạt kiểm tra chất lượng (tối đa ${b.quantity})`}>
            <input
              className={INPUT}
              type="number"
              min="0"
              max={b.quantity}
              step="1"
              required
              value={goodVal}
              onChange={(e) => setGoodVal(e.target.value)}
            />
          </Field>
          <button
            type="submit"
            className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
            disabled={busy}
          >
            Lưu kết quả kiểm tra chất lượng
          </button>
        </form>
      )}
    </article>
  );
}
