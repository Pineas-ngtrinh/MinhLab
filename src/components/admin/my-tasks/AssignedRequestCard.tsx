'use client';
// Thẻ phiếu thẩm định tệp kỹ thuật được giao cho nhân viên (chỉ đo kích thước/ghi chú kỹ thuật, không phát hành báo giá).

import { useState } from 'react';
import type { PrintRequestView } from '../../../contracts/print-requests';
import { PrivatePrintFilePreview } from '../../print-requests/PrivatePrintFilePreview';
import { BUTTON, Field, INPUT } from '../production/ProductionForms';
import { StatusBadge } from '../ui';

export interface AssignedRequestCardProps {
  request: PrintRequestView;
  busy: boolean;
  onSendRequest: (input: unknown, message?: string) => Promise<boolean>;
}

interface FindingDraft {
  requestId: string;
  baseFindings: string;
  baseFlag: boolean;
  text: string;
  flag: boolean;
  dirty: boolean;
}

export function AssignedRequestCard({ request: r, busy, onSendRequest }: AssignedRequestCardProps) {
  const serverFindings = r.technicalFindings ?? '';
  const serverFlag = r.technicalFlag === true;

  const [draft, setDraft] = useState<FindingDraft>(() => ({
    requestId: r.id,
    baseFindings: serverFindings,
    baseFlag: serverFlag,
    text: serverFindings,
    flag: serverFlag,
    dirty: false,
  }));

  const isSameRequest = draft.requestId === r.id;
  const serverChanged = isSameRequest && (draft.baseFindings !== serverFindings || draft.baseFlag !== serverFlag);
  const useServer = !isSameRequest || (!draft.dirty && serverChanged);

  const findingText = useServer ? serverFindings : draft.text;
  const flagProblem = useServer ? serverFlag : draft.flag;
  const hasUnsavedEdits = isSameRequest && draft.dirty;

  function updateDraft(nextText: string, nextFlag: boolean) {
    const baseFindings = useServer ? serverFindings : draft.baseFindings;
    const baseFlag = useServer ? serverFlag : draft.baseFlag;
    setDraft({
      requestId: r.id,
      baseFindings,
      baseFlag,
      text: nextText,
      flag: nextFlag,
      dirty: nextText !== serverFindings || nextFlag !== serverFlag,
    });
  }

  function resetToServer() {
    setDraft({
      requestId: r.id,
      baseFindings: serverFindings,
      baseFlag: serverFlag,
      text: serverFindings,
      flag: serverFlag,
      dirty: false,
    });
  }

  return (
    <article className="space-y-3 rounded-xl border border-[#27313C] bg-[#111216] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-sm font-semibold text-[#F4F1EA]">
          {r.number} · r{r.revision} · SL {r.quantity}
        </h3>
        <StatusBadge tone={r.technicalFlag ? 'warning' : 'accent'}>
          {r.technicalFlag ? 'Đã báo vấn đề cho chủ shop' : 'Thẩm định kỹ thuật'}
        </StatusBadge>
      </div>

      <p className="text-xs text-[#A5ADB8]">
        {r.requested.technology ?? 'FDM'} · {r.requested.material} · {r.requested.color}
        {r.requested.purpose ? ` · ${r.requested.purpose}` : ''}
      </p>

      {r.file && r.file.scanStatus === 'CLEAN' && r.file.availability !== 'PURGED' && (
        <div className="flex flex-wrap items-center gap-3">
          <PrivatePrintFilePreview
            fileId={r.file.id}
            filename={r.file.originalFilename ?? 'model.stl'}
            scanStatus={r.file.scanStatus}
            analysisStatus={r.file.analysisStatus}
          />
          <a
            className="inline-flex min-h-11 items-center rounded-lg border border-[#27313C] px-3 py-2 text-xs text-[#C8A261] hover:border-[#C8A261]"
            href={`/api/print-files/${r.file.id}`}
          >
            Tải tệp gốc để kiểm tra
          </a>
        </div>
      )}

      {r.file?.scanStatus === 'CLEAN' && r.file.analysisStatus === 'MANUAL_REVIEW' && (
        <form
          className="space-y-3 rounded-lg border border-[#27313C] bg-[#0B0F14] p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void onSendRequest({
              action: 'FILE_MANUAL_ANALYSIS',
              id: r.id,
              revision: r.revision,
              input: {
                w: Number(f.get('w')),
                d: Number(f.get('d')),
                h: Number(f.get('h')),
                evidenceCode: `MEAS-${r.number.replace(/[^A-Za-z0-9_-]/g, '')}`,
              },
            }, 'Đã lưu kích thước đo thủ công.');
          }}
        >
          <p className="text-xs font-medium text-[#F4F1EA]">Nhập kích thước đo từ tệp OBJ/STEP</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="X (mm)"><input className={INPUT} name="w" type="number" min="0.001" step="0.001" required /></Field>
            <Field label="Y (mm)"><input className={INPUT} name="d" type="number" min="0.001" step="0.001" required /></Field>
            <Field label="Z (mm)"><input className={INPUT} name="h" type="number" min="0.001" step="0.001" required /></Field>
          </div>
          <button className={BUTTON} disabled={busy}>Lưu kích thước</button>
        </form>
      )}

      {r.technicalFindings && (
        <p className="rounded-lg border border-[#27313C] bg-[#0B0F14] p-2.5 text-xs text-[#A5ADB8]">
          Ghi chú kỹ thuật hiện tại: <span className="text-[#F4F1EA]">{r.technicalFindings}</span>
        </p>
      )}

      {hasUnsavedEdits && serverChanged && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C8A261]/40 bg-[#C8A261]/10 px-3 py-2 text-xs text-[#F4F1EA]">
          <span>Phiếu vừa có cập nhật mới từ máy chủ. Nội dung bạn đang sửa vẫn được giữ nguyên.</span>
          <button
            type="button"
            disabled={busy}
            onClick={resetToServer}
            className="rounded border border-[#C8A261]/50 px-2.5 py-1 text-xs font-medium text-[#E2C18B] hover:bg-[#C8A261]/15"
          >
            Khôi phục theo máy chủ
          </button>
        </div>
      )}

      <form
        className="space-y-2.5 border-t border-[#27313C] pt-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const text = findingText.trim();
          if (!text) return;
          const ok = await onSendRequest({
            action: 'TECHNICAL_FINDING',
            id: r.id,
            revision: r.revision,
            findings: text,
            flagProblem,
          }, 'Đã gửi ghi chú kỹ thuật cho chủ shop.');
          if (ok) {
            setDraft({
              requestId: r.id,
              baseFindings: text,
              baseFlag: flagProblem,
              text,
              flag: flagProblem,
              dirty: false,
            });
          }
        }}
      >
        <Field label="Ghi chú thẩm định kỹ thuật gửi chủ shop (không phát hành báo giá)">
          <textarea
            className={INPUT}
            rows={2}
            maxLength={2000}
            disabled={busy}
            value={findingText}
            onChange={(e) => updateDraft(e.target.value, flagProblem)}
            placeholder="VD: Lưới kín, cần support phần tay, ước tính 45g PLA / 3.5 giờ in..."
          />
        </Field>
        <label className="flex items-center gap-2 text-xs text-[#A5ADB8]">
          <input
            type="checkbox"
            disabled={busy}
            checked={flagProblem}
            onChange={(e) => updateDraft(findingText, e.target.checked)}
          />
          Đánh dấu tệp có vấn đề kỹ thuật cần chủ shop xử lý
        </label>
        <button
          type="submit"
          className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
          disabled={busy || !findingText.trim()}
        >
          Lưu ghi chú thẩm định
        </button>
      </form>
    </article>
  );
}
