'use client';
// Danh sách dòng đơn hàng được giao đóng gói (cả catalogue IN_STOCK/MADE_TO_ORDER và in theo tệp riêng).

import type { CustomProductionItem } from '../../../contracts/custom-production';
import type { ProductionWorkspace } from '../../../contracts/production';
import { shortOrderNumber } from '../../../lib/format';
import { BUTTON } from '../production/ProductionForms';

export interface AssignedPackingListProps {
  items: ProductionWorkspace['items'];
  customItems: CustomProductionItem[];
  variants: ProductionWorkspace['variants'];
  busy: boolean;
  onSendProduction: (input: unknown) => Promise<boolean>;
}

export function AssignedPackingList({
  items,
  customItems,
  variants,
  busy,
  onSendProduction,
}: AssignedPackingListProps) {
  return (
    <section className="space-y-3" aria-label="Đóng gói được giao">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-[#C8A261]">
        Đóng gói ({items.length + customItems.length})
      </h2>

      {items.map((item) => {
        const variantName = variants.find((v) => v.id === item.variantId)?.name ?? item.sku;
        const readyForPacking = item.packingReady === true;
        return (
          <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#27313C] bg-[#111216] p-4">
            <div>
              <p className="text-sm font-medium text-[#F4F1EA]">
                <span className="font-mono text-[#C8A261]">{shortOrderNumber(item.orderNumber)}</span> · {variantName} × {item.quantity}
              </p>
              {item.waitsForEarlierOrder && <p className="mt-0.5 text-xs text-[#C8A261]">Đang chờ đóng gói xong các đơn đặt trước</p>}
              {!readyForPacking && !item.waitsForEarlierOrder && <p className="mt-0.5 text-xs text-[#A5ADB8]">Đang chờ in và kiểm tra xong đủ số lượng</p>}
            </div>
            <button
              type="button"
              className={`${BUTTON} ${readyForPacking ? 'border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]' : ''}`}
              disabled={busy || !readyForPacking}
              onClick={() => void onSendProduction({ action: item.packedAt ? 'READY' : 'PACK', id: item.id })}
            >
              {item.packedAt ? 'Đóng gói xong · Sẵn sàng giao' : 'Bắt đầu đóng gói'}
            </button>
          </div>
        );
      })}

      {customItems.map((item) => {
        const readyForPacking = item.packingReady === true;
        return (
          <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#27313C] bg-[#111216] p-4">
            <div>
              <p className="text-sm font-medium text-[#F4F1EA]">
                <span className="font-mono text-[#C8A261]">{shortOrderNumber(item.orderNumber)}</span> · In theo tệp ({item.materialCode} · {item.color}) × {item.quantity}
              </p>
              {!readyForPacking && <p className="mt-0.5 text-xs text-[#A5ADB8]">Đang chờ in và kiểm tra xong đủ số lượng</p>}
            </div>
            <button
              type="button"
              className={`${BUTTON} ${readyForPacking ? 'border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147]' : ''}`}
              disabled={busy || !readyForPacking}
              onClick={() => void onSendProduction({ action: item.packedAt ? 'CUSTOM_READY' : 'CUSTOM_PACK', id: item.id })}
            >
              {item.packedAt ? 'Đóng gói xong · Sẵn sàng giao' : 'Bắt đầu đóng gói'}
            </button>
          </div>
        );
      })}
    </section>
  );
}
