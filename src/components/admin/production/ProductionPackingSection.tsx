'use client';
// Mục Đóng gói: tách rõ món sẵn sàng đóng gói và món đang chờ đủ sản phẩm đạt kiểm tra chất lượng (cả Catalogue & In theo tệp).

import Link from 'next/link';
import type { CustomProductionItem } from '../../../contracts/custom-production';
import type { ProductionItem, ProductionWorkspace } from '../../../contracts/production';
import { shortOrderNumber } from '../../../lib/format';
import { BUTTON, type Command } from './ProductionForms';
import { describePackingWaitReason, orderAdminHref } from './production-plan-helpers';

export interface ProductionPackingSectionProps {
  data: ProductionWorkspace;
  packingItems: ProductionItem[];
  packedItems: ProductionItem[];
  customPackingItems?: CustomProductionItem[];
  packedCustomItems?: CustomProductionItem[];
  operator: boolean;
  admin: boolean;
  busy: boolean;
  send: Command;
  onAssignPacking: (item: ProductionItem) => void;
  onAssignCustomPacking?: (item: CustomProductionItem) => void;
}

export function ProductionPackingSection({
  data,
  packingItems,
  packedItems,
  customPackingItems = [],
  packedCustomItems = [],
  operator,
  admin,
  busy,
  send,
  onAssignPacking,
  onAssignCustomPacking,
}: ProductionPackingSectionProps) {
  const packerName = (id?: string | null) => {
    if (!id) return 'Chủ shop tự xử lý';
    return (data.operators ?? []).find((op) => op.id === id)?.name ?? 'Nhân viên được giao';
  };

  const catalogueEntries = packingItems.map((item) => {
    const waitReason = describePackingWaitReason(data, item);
    return { kind: 'CATALOG' as const, item, ready: !waitReason, waitReason };
  });

  const customEntries = customPackingItems.map((item) => {
    const batches = data.custom.batches.filter((b) => b.itemId === item.id);
    const openBatch = batches.some((b) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(b.status));
    const goodCount = batches.reduce((sum, b) => sum + b.good, 0);
    const ready = item.packingReady === true || (!openBatch && goodCount === item.quantity);
    const waitReason = ready
      ? null
      : openBatch
        ? 'Đang chờ mẻ in theo tệp hoàn tất và đạt kiểm tra chất lượng.'
        : `Mới đạt ${goodCount}/${item.quantity} sản phẩm; cần tạo mẻ in bù ở mục Lập kế hoạch.`;
    return { kind: 'CUSTOM' as const, item, ready, waitReason };
  });

  const readyRows = [...catalogueEntries.filter((e) => e.ready), ...customEntries.filter((e) => e.ready)];
  const waitingRows = [...catalogueEntries.filter((e) => !e.ready), ...customEntries.filter((e) => !e.ready)];
  const totalPacked = packedItems.length + packedCustomItems.length;

  const subtleBtn = 'min-h-9 rounded-lg border border-[#27313C] px-3 py-1.5 text-xs text-[#A5ADB8] hover:border-[#C8A261] hover:text-[#F4F1EA] disabled:cursor-not-allowed disabled:opacity-40';
  const hasOperators = (data.operators ?? []).length > 0;

  return (
    <section className="space-y-4" aria-label="Đóng gói">
      {readyRows.length === 0 && waitingRows.length === 0 ? (
        <p className="rounded-xl border border-[#27313C] bg-[#111216] p-5 text-sm text-[#A5ADB8]">
          Chưa có đơn nào chờ đóng gói.
        </p>
      ) : (
        <>
          {readyRows.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-5">
              <p className="text-xs font-medium text-[#C8A261]">
                Sẵn sàng đóng gói ngay — làm theo thứ tự ({readyRows.length})
              </p>
              <div className="divide-y divide-[#27313C]">
                {readyRows.map((entry, idx) => {
                  if (entry.kind === 'CATALOG') {
                    const i = entry.item;
                    const variantName = data.variants.find((v) => v.id === i.variantId)?.name ?? i.sku;
                    return (
                      <div key={`cat-${i.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                        <div className="flex min-w-0 items-baseline gap-2.5">
                          <span className="font-mono text-xs text-[#737D89]">#{idx + 1}</span>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                              <Link href={orderAdminHref(i.orderNumber)} className="font-mono font-semibold text-[#C8A261] underline-offset-2 hover:underline">
                                {shortOrderNumber(i.orderNumber)}
                              </Link>
                              <span className="font-medium text-[#F4F1EA]">{variantName} × {i.quantity}</span>
                              <span className="rounded border border-[#27313C] bg-[#0B0F14] px-1.5 py-0.5 text-[11px] text-[#A5ADB8]">Catalogue</span>
                            </div>
                            {i.packedAt && (
                              <p className="text-xs text-[#E2C18B]">
                                Đang đóng gói · bấm &ldquo;Đóng gói xong · Sẵn sàng giao&rdquo; để chuyển sang 4. Giao hàng
                              </p>
                            )}
                            {i.assignedPackerId && (
                              <p className="text-xs text-[#A5ADB8]">
                                Phụ trách: <span className="text-[#F4F1EA]">{packerName(i.assignedPackerId)}</span>
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {operator && (
                            <button
                              type="button"
                              className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
                              disabled={busy}
                              onClick={() => void send({ action: i.packedAt ? 'READY' : 'PACK', id: i.id })}
                            >
                              {i.packedAt ? 'Đóng gói xong · Sẵn sàng giao' : 'Bắt đầu đóng gói'}
                            </button>
                          )}
                          {admin && hasOperators && (
                            <button type="button" className={subtleBtn} disabled={busy} onClick={() => onAssignPacking(i)}>
                              {i.assignedPackerId ? 'Đổi người gói' : 'Giao nhân viên'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }

                  const i = entry.item;
                  return (
                    <div key={`custom-${i.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                      <div className="flex min-w-0 items-baseline gap-2.5">
                        <span className="font-mono text-xs text-[#737D89]">#{idx + 1}</span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <Link href={orderAdminHref(i.orderNumber)} className="font-mono font-semibold text-[#C8A261] underline-offset-2 hover:underline">
                              {shortOrderNumber(i.orderNumber)}
                            </Link>
                            <span className="font-medium text-[#F4F1EA]">{i.materialCode} · {i.color} × {i.quantity}</span>
                            <span className="rounded border border-[#C8A261]/40 bg-[#C8A261]/10 px-1.5 py-0.5 text-[11px] text-[#C8A261]">In theo tệp</span>
                          </div>
                          {i.packedAt && (
                            <p className="text-xs text-[#E2C18B]">
                              Đang đóng gói · bấm &ldquo;Đóng gói xong · Sẵn sàng giao&rdquo; để chuyển sang 4. Giao hàng
                            </p>
                          )}
                          {i.assignedPackerId && (
                            <p className="text-xs text-[#A5ADB8]">
                              Phụ trách: <span className="text-[#F4F1EA]">{packerName(i.assignedPackerId)}</span>
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {operator && (
                          <button
                            type="button"
                            className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]`}
                            disabled={busy}
                            onClick={() => void send({ action: i.packedAt ? 'CUSTOM_READY' : 'CUSTOM_PACK', id: i.id })}
                          >
                            {i.packedAt ? 'Đóng gói xong · Sẵn sàng giao' : 'Bắt đầu đóng gói'}
                          </button>
                        )}
                        {admin && hasOperators && onAssignCustomPacking && (
                          <button type="button" className={subtleBtn} disabled={busy} onClick={() => onAssignCustomPacking(i)}>
                            {i.assignedPackerId ? 'Đổi người gói' : 'Giao nhân viên'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {waitingRows.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-5">
              <p className="text-xs font-medium text-[#A5ADB8]">
                Đang chờ đủ hàng đạt kiểm tra ({waitingRows.length})
              </p>
              <ul className="divide-y divide-[#27313C]">
                {waitingRows.map((entry) => {
                  const isCustom = entry.kind === 'CUSTOM';
                  const orderNumber = entry.item.orderNumber;
                  const title = isCustom
                    ? `${entry.item.materialCode} · ${entry.item.color} × ${entry.item.quantity}`
                    : `${data.variants.find((v) => v.id === entry.item.variantId)?.name ?? entry.item.sku} × ${entry.item.quantity}`;
                  return (
                    <li key={`${entry.kind}-${entry.item.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-1 last:pb-0">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={orderAdminHref(orderNumber)} className="font-mono font-semibold text-[#C8A261] underline-offset-2 hover:underline">
                            {shortOrderNumber(orderNumber)}
                          </Link>
                          <span className="text-[#F4F1EA]">{title}</span>
                          <span className={`rounded border px-1.5 py-0.5 text-[11px] ${isCustom ? 'border-[#C8A261]/40 bg-[#C8A261]/10 text-[#C8A261]' : 'border-[#27313C] bg-[#0B0F14] text-[#A5ADB8]'}`}>
                            {isCustom ? 'In theo tệp' : 'Catalogue'}
                          </span>
                        </div>
                        <p className="text-xs text-[#A5ADB8]">{entry.waitReason}</p>
                      </div>
                      {admin && hasOperators && (
                        <button
                          type="button"
                          className={subtleBtn}
                          disabled={busy}
                          onClick={() => (isCustom ? onAssignCustomPacking?.(entry.item) : onAssignPacking(entry.item))}
                        >
                          Giao trước
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      {totalPacked > 0 && (
        <details className="rounded-xl border border-[#27313C] px-4">
          <summary className="cursor-pointer py-3 text-xs text-[#A5ADB8] hover:text-[#F4F1EA]">
            Đã đóng gói xong ({totalPacked})
          </summary>
          <ul className="divide-y divide-[#27313C] pb-3 text-xs text-[#A5ADB8]">
            {packedItems.map((i) => (
              <li key={`packed-cat-${i.id}`} className="py-2">
                <Link href={orderAdminHref(i.orderNumber)} className="font-mono text-[#C8A261] hover:underline">{shortOrderNumber(i.orderNumber)}</Link>
                {' · '}
                {data.variants.find((v) => v.id === i.variantId)?.name ?? i.sku} × {i.quantity}
              </li>
            ))}
            {packedCustomItems.map((i) => (
              <li key={`packed-custom-${i.id}`} className="py-2">
                <Link href={orderAdminHref(i.orderNumber)} className="font-mono text-[#C8A261] hover:underline">{shortOrderNumber(i.orderNumber)}</Link>
                {' · '}
                {i.materialCode} · {i.color} × {i.quantity}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
