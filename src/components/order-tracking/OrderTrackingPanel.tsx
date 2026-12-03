'use client';
import { CustomerOrderProgress } from '../common/CustomerOrderProgress';
// Bảng theo dõi tiến độ đơn hàng theo mã đơn: hiện trạng thái sản xuất, VietQR, hủy đơn, trả hàng và góp ý.

import { OrderProductionProgress } from '../common/OrderProductionProgress';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';

import { ORDER_STATUS_BADGES, PAYMENT_STATUS_BADGES, paymentRejectionNotice } from '../../lib/order-presentation';
import { formatVND } from '../../lib/format';
import { useTrackedOrder } from '../../hooks/useTrackedOrder';
import { OrderPaymentInstructions } from '../checkout/OrderPaymentInstructions';
import { PaymentDeclarationForm } from './PaymentDeclarationForm';
import { OrderReturnRequestForm } from './OrderReturnRequestForm';
import { OrderFeedbackForm } from './OrderFeedbackForm';
import type { ApiResponse } from '../../contracts/api';

interface OrderTrackingPanelProps {
  orderNumber: string;
  token: string;
}

export default function OrderTrackingPanel({ orderNumber, token }: OrderTrackingPanelProps) {
  const {order,error,isLoading,reload} = useTrackedOrder(orderNumber,token);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  async function cancelOrder() {
    setCancelling(true);
    setCancelError('');
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Order-Tracking-Token': token } : {}) },
        body: JSON.stringify({ action: 'CANCEL_UNPAID', notTransferred: true }),
      });
      const result: ApiResponse<unknown> = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? 'Chưa thể hủy đơn.');
      reload();
    } catch (failure) {
      setCancelError(failure instanceof Error ? failure.message : 'Chưa thể hủy đơn.');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="mx-auto min-h-[70vh] w-full max-w-4xl px-4 py-10 sm:px-8 sm:py-16">
      <header className="mb-8 space-y-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#C8A261]">MinhLab · Tra cứu đơn hàng</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-[#F4F1EA] sm:text-4xl">Tiến độ đơn hàng</h1>
          <button type="button" onClick={reload} disabled={isLoading} className="min-h-11 shrink-0 rounded-lg border border-[#27313C] px-4 text-sm text-[#C8A261] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] disabled:opacity-40">Làm mới</button>
        </div>
        <p className="max-w-2xl text-sm leading-6 text-[#A5ADB8]">Theo dõi đơn bằng tài khoản đã đặt hàng hoặc liên kết bảo mật riêng của đơn.</p>
      </header>

      {isLoading ? (
        <div role="status" aria-live="polite" className="flex min-h-44 items-center justify-center gap-3 rounded-2xl border border-white/[0.08] bg-[#111216] text-sm text-[#A5ADB8]">
          <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin text-[#C8A261] motion-reduce:animate-none" /> Đang tải trạng thái đơn hàng…
        </div>
      ) : error ? (
        <div role="alert" className="space-y-4 rounded-2xl border border-[#EB4037]/30 bg-[#111216] p-6 sm:p-8">
          <p className="text-sm text-[#FF8179]">{error}</p>
          <p className="text-sm leading-6 text-[#A5ADB8]">Nếu bạn đã đăng nhập, xem đơn trong tài khoản. Nếu liên kết hết hạn, vui lòng liên hệ MinhLab và cung cấp mã đơn.</p>
          <Link href="/tai-khoan" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#EB4037] px-4 text-sm font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]">
            Mở tài khoản <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      ) : order ? (
        <section className="space-y-6 rounded-2xl border border-white/[0.08] bg-[#111216] p-5 sm:p-8" aria-label={`Đơn hàng ${order.orderNumber}`}>
          <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-start">
            <div>
              <p className="text-xs text-[#737D89]">Mã đơn hàng</p>
              <p className="mt-1 break-all font-mono text-lg font-semibold text-[#F4F1EA]">{order.orderNumber}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs text-[#737D89]">Trạng thái hiện tại</p>
              <p className="mt-1 text-sm font-semibold text-[#C8A261]">{ORDER_STATUS_BADGES[order.orderStatus].label}</p>
            </div>
          </div>

          {order.orderStatus === 'COMPLETED' ? (
            <OrderFeedbackForm key={order.orderNumber} orderNumber={order.orderNumber} token={token} initial={order.feedback} />
          ) : order.orderStatus !== 'CANCELLED' && (
            <section className="space-y-1 rounded-xl border border-[#27313C] bg-[#141A21] px-4 py-3" aria-labelledby="feedback-availability-title">
              <h2 id="feedback-availability-title" className="text-sm font-semibold text-[#F4F1EA]">Góp ý cho MinhLab</h2>
              <p className="text-sm leading-6 text-[#A5ADB8]">Bạn có thể chấm sao và góp ý khi đơn chuyển sang Đã giao.</p>
            </section>
          )}

          <CustomerOrderProgress order={order} />

          <div className="space-y-3 border-t border-white/[0.08] pt-5">
            <h2 className="text-sm font-semibold text-[#F4F1EA]">Sản phẩm trong đơn</h2>
            {order.items.map((item, index) => (
              <div key={`${item.itemName}-${index}`} className="flex flex-col justify-between gap-1 text-sm sm:flex-row sm:items-center">
                <p className="min-w-0 break-words font-medium text-[#F4F1EA]">{item.itemName} <span className="text-xs font-normal text-[#A5ADB8]">×{item.quantity}</span></p>
                <span className="font-mono text-[#F4F1EA]">{formatVND(item.lineTotal)}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.08] pt-4 text-sm">
            <span className="text-[#A5ADB8]">Tổng đơn hàng</span>
            <span className="font-mono font-semibold text-[#F4F1EA]">{formatVND(order.grandTotal)}</span>
          </div>
          <dl className="grid gap-3 border-t border-white/[0.08] pt-4 text-sm sm:grid-cols-2">
            <div><dt className="text-[#A5ADB8]">Người đặt</dt><dd className="mt-1 text-[#F4F1EA]">{order.customerName} · {order.customerPhone}</dd><dd className="break-all text-xs text-[#A5ADB8]">{order.customerEmail}</dd></div>
            <div><dt className="text-[#A5ADB8]">Người nhận</dt><dd className="mt-1 text-[#F4F1EA]">{order.shippingRecipientName} · {order.shippingRecipientPhone}</dd><dd className="mt-1 break-words text-xs text-[#A5ADB8]">{[order.shippingAddress, order.shippingWardName, order.shippingProvinceName].filter(Boolean).join(', ')}</dd></div>
          </dl>
          {order.customerNote && (
            <div className="space-y-1 border-t border-white/[0.08] pt-4 text-sm">
              <h2 className="font-semibold text-[#F4F1EA]">Ghi chú gửi xưởng</h2>
              <p className="whitespace-pre-wrap break-words leading-6 text-[#A5ADB8]">{order.customerNote}</p>
            </div>
          )}
          <OrderProductionProgress items={order.production} />
          {order.shipment && (order.shipment.carrierName || order.shipment.trackingNumber) && (
            <dl className="space-y-2 border-t border-white/[0.08] pt-4 text-sm">
              {order.shipment.carrierName && <div><dt className="text-[#A5ADB8]">Đơn vị vận chuyển</dt><dd className="break-words text-[#F4F1EA]">{order.shipment.carrierName}</dd></div>}
              {order.shipment.trackingNumber && <div><dt className="text-[#A5ADB8]">Mã vận đơn</dt><dd className="break-all font-mono text-[#F4F1EA]">{order.shipment.trackingNumber}</dd></div>}
            </dl>
          )}
          <p className="text-xs text-[#737D89]">Thanh toán: {PAYMENT_STATUS_BADGES[order.paymentStatus].label}</p>
          {order.orderStatus === 'PENDING_PAYMENT' && order.paymentStatus === 'UNPAID' && order.payment?.verificationStatus === 'REJECTED' && (
            <p role="status" className="border-l-2 border-[#C8A261] pl-3 text-sm leading-6 text-[#A5ADB8]">{paymentRejectionNotice(order.payment.rejectionReason)}</p>
          )}
          {order.orderStatus === 'PENDING_PAYMENT' && order.paymentStatus === 'UNPAID' && order.payment?.paymentMethod === 'VIETQR' &&
            (order.payment.verificationStatus === 'REJECTED' || (order.payment.verificationStatus === 'PENDING' && !order.payment.transferredAt)) && (
              <OrderPaymentInstructions orderNumber={order.orderNumber} payment={order.payment} />
            )}
          {order.orderStatus === 'SHIPPED' && <p className="border-l-2 border-[#C8A261] pl-3 text-sm leading-6 text-[#A5ADB8]">Đơn đang được bàn giao và vận chuyển nên chưa thể hủy. Sau khi trạng thái chuyển sang “Đã giao”, bạn có thể gửi yêu cầu hoàn hàng nếu không hài lòng.</p>}
          {order.orderStatus === 'COMPLETED' && (order.paymentStatus === 'PAID' || order.returnRequest) && <OrderReturnRequestForm orderNumber={order.orderNumber} token={token} request={order.returnRequest} onSuccess={reload} />}
          {order.orderStatus === 'PENDING_PAYMENT' && order.paymentStatus === 'UNPAID' && order.payment &&
            (order.payment.verificationStatus === 'REJECTED' || !order.payment.transferredAt) && (
              <PaymentDeclarationForm orderNumber={order.orderNumber} trackingToken={token} onSuccess={reload} />
            )}
          {order.orderStatus === 'PENDING_PAYMENT' && order.paymentStatus === 'UNPAID' && order.payment?.verificationStatus === 'PENDING' && order.payment.transferredAt && (
            <p role="status" className="border-t border-white/[0.08] pt-4 text-sm text-[#C8A261]">Đã nhận khai báo chuyển khoản. Đơn đang chờ nhân viên đối soát tài khoản thực tế.</p>
          )}
          {order.orderStatus === 'PENDING_PAYMENT' && order.paymentStatus === 'UNPAID' && order.paymentTiming === 'PREPAID' && order.payment &&
            (order.payment.verificationStatus === 'REJECTED' || !order.payment.transferredAt) && (
              <details className="space-y-3 border-t border-white/[0.08] pt-4">
                <summary className="cursor-pointer text-sm text-[#FF8179]">Hủy đơn chưa thanh toán</summary>
                <p className="text-sm leading-6 text-[#A5ADB8]">Nếu đã chuyển khoản, hãy báo giao dịch để MinhLab đối soát.</p>
                <button type="button" disabled={cancelling} onClick={() => void cancelOrder()} className="min-h-11 rounded-lg border border-[#EB4037]/40 px-4 text-sm text-[#FF8179] disabled:opacity-50">
                  {cancelling ? 'Đang hủy…' : 'Tôi chưa chuyển khoản, hủy đơn'}
                </button>
                {cancelError && <p role="alert" className="text-sm text-[#FF8179]">{cancelError}</p>}
              </details>
            )}
        </section>
      ) : null}
    </div>
  );
}
