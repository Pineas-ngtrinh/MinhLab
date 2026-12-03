'use client';
// Quản lý đơn in theo tệp: tạo mẻ riêng (giờ Việt Nam), theo dõi mẻ in/QC và tái sử dụng trong bước Lập kế hoạch.

import { useState } from 'react';
import Link from 'next/link';
import type { CustomBatch, CustomProductionItem, CustomProductionView } from '../../../contracts/custom-production';
import type { Revision } from '../../../contracts/production';
import { shortOrderNumber } from '../../../lib/format';
import { CustomBatchRow } from './CustomBatchRow';
import { BUTTON, Field, INPUT, type Command } from './ProductionForms';
import { orderAdminHref } from './production-plan-helpers';

// Hiện link tải tệp cho WORKSHOP_OPERATOR khi đơn đã thanh toán, đang sản xuất và nhân viên được giao chạy máy hoặc QC. Đóng gói không được tải tệp 3D.
export function canOperatorDownloadCustomFile(
  item: Pick<CustomProductionItem, 'id' | 'paymentStatus' | 'orderStatus'> & { canDownloadFile?: boolean },
  batches: readonly (Pick<CustomBatch, 'itemId' | 'status'> & { assignedOperatorId?: string | null; assignedQcId?: string | null })[],
  userId?: string,
): boolean {
  const orderOpenForPrinting = item.paymentStatus === 'PAID'
    && (item.orderStatus === 'CONFIRMED' || item.orderStatus === 'IN_PRODUCTION');
  if (!orderOpenForPrinting) return false;
  if (!userId) return item.canDownloadFile === true;
  return batches.some((batch) =>
    batch.itemId === item.id
    && (
      (batch.assignedOperatorId === userId && ['QUEUED', 'PRINTING', 'POST_PROCESSING'].includes(batch.status))
      || (batch.assignedQcId === userId && batch.status === 'QC_PENDING')
    ));
}

export function customItemMissingQuantity(item: CustomProductionItem, batches: readonly CustomBatch[]): number {
  return item.quantity - batches.reduce(
    (n, b) => n + (['FAILED', 'COMPLETED', 'CANCELLED'].includes(b.status) ? b.good : b.quantity),
    0,
  );
}

export function CustomApprovalCard({
  item: i,
  missing,
  profiles,
  serverTime,
  send,
  busy,
  onOpenConfig,
}: {
  item: CustomProductionItem;
  missing: number;
  profiles: Revision[];
  serverTime?: string;
  send: Command;
  busy: boolean;
  onOpenConfig?: () => void;
}) {
  const [show, setShow] = useState(false);
  void serverTime;

  const matchingProfiles = profiles
    .filter((r): r is Extract<Revision, { kind: 'PROFILE' }> => r.kind === 'PROFILE' && r.status === 'PUBLISHED' && r.body.technology === i.technology)
    .sort((a, b) => {
      const aExact = Number(a.body.material === i.materialCode) + Number(a.body.color === i.color);
      const bExact = Number(b.body.material === i.materialCode) + Number(b.body.color === i.color);
      return bExact - aExact || a.code.localeCompare(b.code);
    });

  return (
    <article className="space-y-3 rounded-xl border border-[#27313C] bg-[#0B0F14] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-[#C8A261]/40 bg-[#C8A261]/10 px-2 py-0.5 text-[11px] font-medium text-[#C8A261]">
            In theo tệp
          </span>
          <Link href={orderAdminHref(i.orderNumber)} className="font-mono text-sm font-semibold text-[#F4F1EA] underline-offset-2 hover:underline">
            {shortOrderNumber(i.orderNumber)}
          </Link>
          <span className="text-xs text-[#A5ADB8]">
            {i.materialCode} · {i.color} · {i.length} × {i.width} × {i.height} mm · cần tạo mẻ cho {missing}/{i.quantity} sản phẩm
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {i.fileId && (
            <a className="text-xs text-[#C8A261] underline underline-offset-2 hover:text-[#E2C18B]" href={`/api/print-files/${i.fileId}`}>
              Tải tệp 3D
            </a>
          )}
          <button
            type="button"
            className={`${BUTTON} ${!show ? 'border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]' : ''}`}
            disabled={busy}
            onClick={() => setShow(!show)}
          >
            {show ? 'Đóng biểu mẫu' : 'Tạo và duyệt mẻ in'}
          </button>
        </div>
      </div>

      {matchingProfiles.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C8A261]/40 bg-[#C8A261]/10 px-3 py-2 text-xs text-[#F4F1EA]">
          <span>Chưa có cấu hình máy in công nghệ {i.technology} được công bố.</span>
          {onOpenConfig && (
            <button type="button" className="underline text-[#C8A261]" onClick={onOpenConfig}>
              Mở Cài đặt xưởng
            </button>
          )}
        </div>
      )}

      {show && (
        <form
          className="space-y-4 border-t border-[#27313C] pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void send({
              action: 'CUSTOM_APPROVE',
              input: {
                itemId: i.id,
                profileId: String(f.get('profileId')),
                quantity: Number(f.get('quantity')),
                durationMinutes: Number(f.get('durationMinutes')),
                materialQuantity: Number(f.get('materialQuantity')),
                evidenceCode: String(f.get('evidenceCode')),
                confirmed: f.get('confirmed') === 'on',
              },
            }).then((ok) => { if (ok) setShow(false); });
          }}
        >
          <Field label="Cấu hình máy in đã công bố (khớp công nghệ)">
            <select className={INPUT} name="profileId" required defaultValue={matchingProfiles[0]?.id ?? ''}>
              <option value="">Chọn cấu hình</option>
              {matchingProfiles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.body.name || r.code} · {r.body.material} · {r.body.color}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Số lượng trong mẻ">
              <input className={INPUT} name="quantity" type="number" min="1" max={missing} step="1" required defaultValue={missing} />
            </Field>
            <Field label="Thời lượng mẻ (phút)">
              <input className={INPUT} name="durationMinutes" type="number" min="1" max={1000000} step="1" required placeholder="VD: 120" />
            </Field>
            <Field label="Vật liệu cho mẻ (g/ml)">
              <input className={INPUT} name="materialQuantity" type="number" min="0.001" max={1000000} step="0.001" required placeholder="VD: 45" />
            </Field>
          </div>
          <Field label="Mã xác nhận cách xếp bàn in">
            <input
              className={INPUT}
              name="evidenceCode"
              required
              maxLength={40}
              pattern="[A-Za-z0-9_\-]+"
              defaultValue={`CUSTOM-${i.orderNumber.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20)}`}
            />
          </Field>
          <label className="flex items-start gap-2.5 text-xs leading-5 text-[#A5ADB8]">
            <input type="checkbox" name="confirmed" required className="mt-0.5" />
            Tôi đã kiểm tra tệp, số lượng, cấu hình máy và vật liệu. Duyệt sẽ tạo mẻ và giữ chỗ nguồn lực nhưng chưa chạy máy.
          </label>
          <button className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`} disabled={busy || matchingProfiles.length === 0}>
            Duyệt mẻ và giữ chỗ máy in / vật liệu
          </button>
        </form>
      )}
    </article>
  );
}

function CustomItem({
  i,
  batches,
  profiles,
  role,
  userId,
  operators,
  serverTime,
  onAssignBatch,
  onAssignPacking,
  send,
  busy,
}: {
  i: CustomProductionItem;
  batches: CustomBatch[];
  profiles: Revision[];
  role: string;
  userId: string;
  operators: readonly { id: string; name: string }[];
  serverTime?: string;
  onAssignBatch?: (batch: CustomBatch, step: 'PRINT' | 'QC') => void;
  onAssignPacking?: (item: CustomProductionItem) => void;
  send: Command;
  busy: boolean;
}) {
  const isAdmin = role === 'ADMIN';
  const canPackCustom = isAdmin || (role === 'WORKSHOP_OPERATOR' && i.assignedPackerId === userId);
  const canDownloadFile = Boolean(i.fileId) && (
    isAdmin
    || (role === 'WORKSHOP_OPERATOR' && (i.canDownloadFile === true || canOperatorDownloadCustomFile(i, batches, userId)))
  );
  const packerName = i.assignedPackerId
    ? (operators.find((op) => op.id === i.assignedPackerId)?.name ?? 'Nhân viên được giao')
    : 'Chủ shop tự xử lý';
  const missing = customItemMissingQuantity(i, batches);

  return (
    <article className="space-y-4 border-t border-[#27313C] py-5">
      <h3 className="break-words font-mono text-sm">{i.orderNumber} · {i.quantity} sản phẩm theo yêu cầu</h3>
      <p className="text-sm text-[#A5ADB8]">
        {i.materialCode} · {i.color} · {i.length} × {i.width} × {i.height} mm · Chưa có mẻ in: {missing}
      </p>

      {canDownloadFile && i.fileId && (
        <a
          className="inline-block py-1 text-sm text-admin-accent underline hover:text-admin-accent-hover"
          href={`/api/print-files/${i.fileId}`}
        >
          Tải phiên bản tệp đã duyệt
        </a>
      )}

      {isAdmin && missing > 0 && !i.packedAt && (
        <CustomApprovalCard item={i} missing={missing} profiles={profiles} serverTime={serverTime} send={send} busy={busy} />
      )}

      {batches.map((b) => (
        <CustomBatchRow
          key={b.id}
          batch={b}
          item={i}
          role={role}
          userId={userId}
          operators={operators}
          onAssign={onAssignBatch ? (step) => onAssignBatch(b, step) : undefined}
          send={send}
          busy={busy}
        />
      ))}

      {!i.readyAt && (
        <div className="space-y-2 border-t border-[#27313C] pt-3">
          {isAdmin && (
            <p className="text-xs text-[#A5ADB8]">
              Đóng gói: <span className="text-[#F4F1EA]">{packerName}</span>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {canPackCustom && (
              <button
                className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
                disabled={busy}
                onClick={() => void send({ action: i.packedAt ? 'CUSTOM_READY' : 'CUSTOM_PACK', id: i.id })}
              >
                {i.packedAt ? 'Đóng gói xong · Sẵn sàng giao' : 'Chuyển sang đóng gói'}
              </button>
            )}
            {isAdmin && onAssignPacking && (
              <button type="button" className={BUTTON} disabled={busy} onClick={() => onAssignPacking(i)}>
                Giao việc · Đóng gói
              </button>
            )}
          </div>
        </div>
      )}
      {i.readyAt && <p className="text-sm text-admin-success">Đã đóng gói toàn bộ sản phẩm theo yêu cầu.</p>}
    </article>
  );
}

export function CustomProductionPanel({
  data,
  profiles,
  role,
  userId,
  operators = [],
  serverTime,
  onAssignBatch,
  onAssignPacking,
  send,
  busy,
}: {
  data: CustomProductionView;
  profiles: Revision[];
  role: string;
  userId: string;
  operators?: readonly { id: string; name: string }[];
  serverTime?: string;
  onAssignBatch?: (batch: CustomBatch, step: 'PRINT' | 'QC') => void;
  onAssignPacking?: (item: CustomProductionItem) => void;
  send: Command;
  busy: boolean;
}) {
  if (role !== 'ADMIN' && role !== 'WORKSHOP_OPERATOR') {
    return (
      <section className="space-y-3 rounded-xl border border-[#27313C] p-4">
        <h2 className="text-xl font-semibold">Đơn in theo yêu cầu</h2>
        <p className="text-sm leading-6 text-[#A5ADB8]">
          Chỉ quản trị viên hoặc nhân viên vận hành xưởng được truy cập khu vực đơn in theo tệp.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">Đơn in theo tệp đã thanh toán</h2>
      <p className="max-w-3xl text-sm text-[#A5ADB8]">
        Mỗi tệp 3D được tạo mẻ riêng; thông số in là gợi ý và xưởng tự điều chỉnh khi chạy máy thực tế.
      </p>
      {data.items.length === 0 ? (
        <p className="py-8 text-sm text-[#A5ADB8]">Chưa có đơn in theo tệp nào chờ sản xuất.</p>
      ) : (
        data.items.map((i) => (
          <CustomItem
            key={i.id}
            i={i}
            batches={data.batches.filter((b) => b.itemId === i.id)}
            profiles={profiles}
            role={role}
            userId={userId}
            operators={operators}
            serverTime={serverTime}
            onAssignBatch={onAssignBatch}
            onAssignPacking={onAssignPacking}
            send={send}
            busy={busy}
          />
        ))
      )}
    </section>
  );
}
