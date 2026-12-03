'use client';
// Mục Giao hàng: bàn giao đơn đã đóng gói cho đơn vị vận chuyển và xác nhận khách đã nhận hàng.

import Link from 'next/link';
import { shortOrderNumber } from '../../../lib/format';
import { StatusBadge } from '../ui';
import { BUTTON, INPUT } from './ProductionForms';
import { orderAdminHref } from './production-plan-helpers';
import { useShippingHandover, type ShippingHandoverState } from './useShippingHandover';

export interface ShippingHandoverSectionProps {
  handover?: ShippingHandoverState;
  reloadKey?: number;
  onUpdated?: () => void;
  readyPackCount?: number;
  printQcCount?: number;
  onOpenPacking?: () => void;
  onOpenPrintQc?: () => void;
}

export function ShippingHandoverSection({
  handover: externalHandover,
  reloadKey = 0,
  onUpdated,
  readyPackCount = 0,
  printQcCount = 0,
  onOpenPacking,
  onOpenPrintQc,
}: ShippingHandoverSectionProps) {
  const internalHandover = useShippingHandover(!externalHandover, reloadKey, onUpdated ?? (() => {}));
  const {
    readyOrders,
    shippedOrders,
    loading,
    busyOrder,
    error,
    notice,
    carrierByOrder,
    trackingByOrder,
    setCarrier,
    setTracking,
    reload,
    updateStatus,
  } = externalHandover ?? internalHandover;

  const totalOpen = readyOrders.length + shippedOrders.length;

  return (
    <section className="space-y-4" aria-label="Giao hàng">
      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EB4037]/40 bg-[#EB4037]/5 p-3.5 text-sm text-[#FFB0A7]">
          <span>{error}</span>
          <button type="button" className={BUTTON} onClick={reload}>Thử lại</button>
        </div>
      )}
      {notice && <p role="status" className="rounded-xl border border-[#27313C] bg-[#111216] p-3.5 text-sm text-admin-success">{notice}</p>}

      {loading && totalOpen === 0 ? (
        <p className="rounded-xl border border-[#27313C] bg-[#111216] p-5 text-sm text-[#A5ADB8]">Đang kiểm tra đơn chờ giao…</p>
      ) : totalOpen === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#27313C] bg-[#111216] p-5">
          <div className="space-y-1">
            <p className="text-sm font-medium text-[#F4F1EA]">Chưa có đơn nào chờ gửi hàng.</p>
            <p className="text-xs text-[#A5ADB8]">
              Đơn hàng sẽ tự chuyển sang đây ngay sau khi hoàn tất bước 3. Đóng gói (bấm &ldquo;Đóng gói xong · Sẵn sàng giao&rdquo;).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onOpenPacking && (
              <button type="button" className={`${BUTTON} border-[#C8A261] text-[#E2C18B]`} onClick={onOpenPacking}>
                Sang 3. Đóng gói{readyPackCount > 0 ? ` (${readyPackCount})` : ''} →
              </button>
            )}
            {onOpenPrintQc && printQcCount > 0 && (
              <button type="button" className={BUTTON} onClick={onOpenPrintQc}>
                Xem 2. Đang in ({printQcCount})
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {readyOrders.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-5">
              <p className="text-xs font-medium text-[#C8A261]">
                Chờ gửi hàng ({readyOrders.length})
              </p>
              <div className="divide-y divide-[#27313C]">
                {readyOrders.map((order) => {
                  const recipient = order.shippingRecipientName || order.customerName;
                  const address = [order.shippingAddress, order.shippingWardName, order.shippingProvinceName].filter(Boolean).join(', ');
                  const isBusy = busyOrder === order.orderNumber;
                  return (
                    <article key={order.orderNumber} className="space-y-3 py-3.5 first:pt-1 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={orderAdminHref(order.orderNumber)} className="font-mono text-sm font-semibold text-[#C8A261] underline-offset-2 hover:underline">
                            {shortOrderNumber(order.orderNumber)}
                          </Link>
                          <span className="text-sm font-medium text-[#F4F1EA]">{recipient}</span>
                          {order.shippingRecipientPhone && <span className="text-xs text-[#A5ADB8]">{order.shippingRecipientPhone}</span>}
                        </div>
                        <span className="text-xs text-[#A5ADB8]">
                          {order.items.map((i) => `${i.itemName} ×${i.quantity}`).join(', ')}
                        </span>
                      </div>
                      {address && <p className="text-xs text-[#A5ADB8]">{address}</p>}
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          aria-label={`Đơn vị vận chuyển cho ${order.orderNumber}`}
                          className={`${INPUT} !mt-0 sm:max-w-[200px]`}
                          placeholder="ĐVVC (VD: GHTK, GHN)"
                          maxLength={120}
                          value={carrierByOrder[order.orderNumber] ?? ''}
                          disabled={Boolean(busyOrder)}
                          onChange={(e) => setCarrier(order.orderNumber, e.target.value)}
                        />
                        <input
                          aria-label={`Mã vận đơn cho ${order.orderNumber}`}
                          className={`${INPUT} !mt-0 sm:max-w-[200px]`}
                          placeholder="Mã vận đơn (tùy chọn)"
                          maxLength={120}
                          value={trackingByOrder[order.orderNumber] ?? ''}
                          disabled={Boolean(busyOrder)}
                          onChange={(e) => setTracking(order.orderNumber, e.target.value)}
                        />
                        <button
                          type="button"
                          className={`${BUTTON} border-[#EB4037] bg-[#EB4037] font-semibold text-white hover:bg-[#FF5147] sm:ml-auto`}
                          disabled={Boolean(busyOrder)}
                          onClick={() => void updateStatus(order.orderNumber, 'SHIPPED')}
                        >
                          {isBusy ? 'Đang lưu…' : 'Đã gửi hàng'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {shippedOrders.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#27313C] bg-[#111216] p-4 sm:p-5">
              <p className="text-xs font-medium text-[#A5ADB8]">
                Đang giao ({shippedOrders.length})
              </p>
              <div className="divide-y divide-[#27313C]">
                {shippedOrders.map((order) => {
                  const isBusy = busyOrder === order.orderNumber;
                  const trackingInfo = [order.shipment?.carrierName, order.shipment?.trackingNumber].filter(Boolean).join(' · ');
                  return (
                    <article key={order.orderNumber} className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-0">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={orderAdminHref(order.orderNumber)} className="font-mono text-sm font-semibold text-[#C8A261] underline-offset-2 hover:underline">
                            {shortOrderNumber(order.orderNumber)}
                          </Link>
                          <StatusBadge tone="neutral">Đang giao</StatusBadge>
                          {trackingInfo && <span className="text-xs text-[#C8A261]">{trackingInfo}</span>}
                        </div>
                        <p className="text-xs text-[#A5ADB8]">
                          {order.shippingRecipientName || order.customerName} · {order.items.map((i) => `${i.itemName} ×${i.quantity}`).join(', ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        className={`${BUTTON} border-[#C8A261] bg-[#C8A261] font-semibold text-[#0B0B0E] hover:bg-[#B89251]`}
                        disabled={Boolean(busyOrder)}
                        onClick={() => void updateStatus(order.orderNumber, 'COMPLETED')}
                      >
                        {isBusy ? 'Đang hoàn tất…' : 'Khách đã nhận · Hoàn tất'}
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
