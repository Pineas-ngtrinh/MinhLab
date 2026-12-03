'use client';
// Biểu mẫu phát hành báo giá chính thức (chỉ ADMIN); tự điền vật liệu/kích thước từ tệp và hiển thị ghi chú thẩm định kỹ thuật.

import type { PrintRequestView, PrintRequestWorkspace } from '../../contracts/print-requests';
import { BUTTON, Field, INPUT } from '../admin/production/ProductionForms';
import { futureLocalInput } from './print-request-labels';

export interface PrintQuoteFormProps {
  request: PrintRequestView;
  materials: PrintRequestWorkspace['materials'];
  send: (v: unknown) => Promise<boolean>;
  busy: boolean;
}

export function PrintQuoteForm({ request, materials, send, busy }: PrintQuoteFormProps) {
  const suggestedMaterial =
    materials.find((m) => m.name.toLowerCase().includes(request.requested.material.trim().toLowerCase()))?.id
    ?? materials[0]?.id
    ?? '';
  const sourceSize = request.file?.analysis?.bboxMm;
  const defaultEvidence = `KT-${request.number.replace(/[^A-Za-z0-9_-]/g, '') || 'MINHLAB'}`;

  return (
    <form
      className="space-y-4 rounded-xl border border-[#27313C] bg-[#0B0F14] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const str = (k: string) => String(f.get(k) ?? '');
        const n = (k: string) => Number(f.get(k));
        void send({
          action: 'ISSUE',
          id: request.id,
          revision: request.revision,
          input: {
            materialId: str('materialId'),
            color: str('color'),
            length: n('length'),
            width: n('width'),
            height: n('height'),
            scale: n('scale'),
            unitPrice: n('unitPrice'),
            shipping: n('shipping'),
            validUntil: new Date(str('validUntil')).toISOString(),
            promisedFinishAt: new Date(str('promisedFinishAt')).toISOString(),
            terms: str('terms'),
            evidenceCode: str('evidenceCode'),
            checksConfirmed: f.get('checksConfirmed') === 'on',
          },
        });
      }}
    >
      <h3 className="font-semibold">Soạn báo giá ({request.quantity} bản)</h3>
      {request.technicalFindings && (
        <div
          className={`rounded-lg border p-3 text-xs ${
            request.technicalFlag
              ? 'border-[#EB4037]/50 bg-[#EB4037]/10 text-[#FFB0A7]'
              : 'border-[#C8A261]/40 bg-[#C8A261]/10 text-[#F4F1EA]'
          }`}
        >
          <p className="font-semibold">
            {request.technicalFlag ? 'Cảnh báo kỹ thuật từ nhân viên thẩm định:' : 'Ghi chú thẩm định kỹ thuật:'}
          </p>
          <p className="mt-1 whitespace-pre-wrap">{request.technicalFindings}</p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vật liệu">
          <select className={INPUT} name="materialId" required defaultValue={suggestedMaterial}>
            <option value="">Chọn vật liệu</option>
            {materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Màu chốt">
          <input className={INPUT} required name="color" maxLength={60} defaultValue={request.requested.color} />
        </Field>
        <Field label="Giá mỗi bản (VND)">
          <input className={INPUT} name="unitPrice" type="number" min="1" step="1" required placeholder="VD: 120000" />
        </Field>
        <Field label="Phí giao hàng (VND)">
          <input className={INPUT} name="shipping" type="number" min="0" step="1000" required defaultValue={30000} />
        </Field>
        <Field label="Kích thước X (mm)">
          <input className={INPUT} name="length" type="number" min="0.01" step="0.01" required defaultValue={sourceSize?.w} />
        </Field>
        <Field label="Kích thước Y (mm)">
          <input className={INPUT} name="width" type="number" min="0.01" step="0.01" required defaultValue={sourceSize?.d} />
        </Field>
        <Field label="Kích thước Z (mm)">
          <input className={INPUT} name="height" type="number" min="0.01" step="0.01" required defaultValue={sourceSize?.h} />
        </Field>
        <Field label="Tỷ lệ (%)">
          <input className={INPUT} name="scale" type="number" min="1" step="1" required defaultValue={100} />
        </Field>
        <Field label="Hiệu lực báo giá đến">
          <input className={INPUT} name="validUntil" type="datetime-local" required defaultValue={futureLocalInput(3)} />
        </Field>
        <Field label="Dự kiến hoàn thành">
          <input className={INPUT} name="promisedFinishAt" type="datetime-local" required defaultValue={futureLocalInput(5)} />
        </Field>
      </div>

      <Field label="Điều khoản gửi khách">
        <textarea
          className={INPUT}
          name="terms"
          maxLength={6000}
          required
          defaultValue="Xưởng đã kiểm tra file mô hình. Giá đã gồm vật liệu và hoàn thiện cơ bản; đơn bắt đầu in sau khi xác nhận thanh toán VietQR."
        />
      </Field>
      <input type="hidden" name="evidenceCode" value={defaultEvidence} />
      <label className="flex items-start gap-2.5 text-sm">
        <input name="checksConfirmed" type="checkbox" required defaultChecked className="mt-1" />
        Đã kiểm tra file, kích thước, vật liệu và giá chốt.
      </label>
      <button
        className={`${BUTTON} bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
        disabled={busy || !request.rightsAccepted || request.file?.scanStatus !== 'CLEAN' || request.file.analysisStatus !== 'COMPLETE'}
      >
        Gửi báo giá cho khách
      </button>
    </form>
  );
}
