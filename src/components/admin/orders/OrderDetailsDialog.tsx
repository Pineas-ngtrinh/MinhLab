'use client';
// Hộp thoại chi tiết đơn hàng, vận chuyển, góp ý khách hàng và xử lý trả hàng / hoàn tiền (chỉ ADMIN).

import { useState } from 'react';
import { formatVND } from '../../../lib/format';
import { ORDER_STATUS_BADGES, PAYMENT_STATUS_BADGES } from '../../../lib/order-presentation';
import { canCancelPaidOrder } from '../../../domain/orders/order-policy';
import type { OrderItemAdmin, OrderReturnAction } from '../admin.types';
import { Button, Dialog, StatusBadge } from '../ui';
import { formatAdminTime } from './order-helpers';

export interface OrderDetailsDialogProps {
  order: OrderItemAdmin;
  canProcessReturns: boolean;
  updatingReturnOrderNumber: string | null;
  actionError: string;
  onClose: () => void;
  onReturnAction: (number: string, action: OrderReturnAction) => Promise<boolean>;
}

export function OrderDetailsDialog({
  order,
  canProcessReturns,
  updatingReturnOrderNumber,
  actionError,
  onClose,
  onReturnAction,
}: OrderDetailsDialogProps) {
  const [refundForm, setRefundForm] = useState<{ key: string; amount: string; transactionReference: string } | null>(null);
  const refundFormKey = `${order.orderNumber}:${order.returnRequest?.status ?? ''}`;
  const activeRefundForm = refundForm?.key === refundFormKey
    ? refundForm
    : { key: refundFormKey, amount: order.grandTotal ? String(order.grandTotal) : '', transactionReference: '' };
  const busy = updatingReturnOrderNumber === order.orderNumber;

  const shippingAddressText = [
    order.shippingAddress,
    order.shippingWardName,
    ['Việt Nam', 'Chưa tách riêng'].includes(order.shippingProvinceName) ? undefined : order.shippingProvinceName,
  ].filter(Boolean).join(', ') || 'Chưa cung cấp';

  return (
    <Dialog open title={`Đơn hàng ${order.orderNumber}`} onClose={onClose}>
      <div className="space-y-4">
        {order.feedback && (
          <section className="space-y-2 rounded-md border border-admin-border bg-admin-subtle p-3">
            <h3 className="text-sm font-semibold text-admin-text">Góp ý từ khách hàng</h3>
            <p className="text-sm tabular-nums text-admin-secondary">{order.feedback.rating}/5 sao</p>
            {order.feedback.comment && <p className="whitespace-pre-wrap break-words text-sm text-admin-text">{order.feedback.comment}</p>}
          </section>
        )}

        <section className="grid gap-2 border-b border-admin-border pb-4 text-sm sm:grid-cols-2">
          <div><p className="text-xs text-admin-muted">Khách hàng</p><p className="mt-1 font-medium text-admin-text">{order.customerName || 'Chưa cung cấp'}</p></div>
          <div><p className="text-xs text-admin-muted">Điện thoại</p><p className="mt-1 text-admin-text">{order.customerPhone === 'N/A' ? 'Chưa cung cấp' : order.customerPhone || 'Chưa cung cấp'}</p></div>
          <div className="sm:col-span-2"><p className="text-xs text-admin-muted">Thư điện tử</p><p className="mt-1 break-all text-admin-text">{order.customerEmail === 'N/A' ? 'Chưa cung cấp' : order.customerEmail || 'Chưa cung cấp'}</p></div>
          <div className="sm:col-span-2"><p className="text-xs text-admin-muted">Người nhận</p><p className="mt-1 text-admin-text">{order.shippingRecipientName} · {order.shippingRecipientPhone}</p></div>
          <div className="sm:col-span-2"><p className="text-xs text-admin-muted">Địa chỉ giao hàng</p><p className="mt-1 text-admin-text">{shippingAddressText}</p></div>
        </section>

        {!!order.items?.length && (
          <section aria-label="Mặt hàng trong đơn" className="overflow-x-auto rounded-md border border-admin-border">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="border-b border-admin-border bg-admin-subtle text-xs text-admin-secondary">
                <tr>
                  <th scope="col" className="px-3 py-3">Sản phẩm</th>
                  <th scope="col" className="px-3 py-3 text-right">SL</th>
                  <th scope="col" className="px-3 py-3 text-right">Đơn giá</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-admin-border">
                {order.items.map((item, index) => (
                  <tr key={index}>
                    <td className="px-3 py-3">
                      <p className="font-medium">{item.itemName}</p>
                      {item.material && <p className="mt-1 text-xs text-admin-muted">{item.material}</p>}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{item.quantity}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{formatVND(item.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {order.customerNote && (
          <div className="rounded-md border border-admin-border bg-admin-subtle p-3">
            <p className="text-xs font-medium text-admin-secondary">Ghi chú của khách</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-admin-text">{order.customerNote}</p>
          </div>
        )}

        <dl className="grid gap-y-3 text-sm sm:grid-cols-[170px_1fr]">
          <dt className="text-admin-muted">Phương thức thanh toán</dt>
          <dd className="text-admin-text">{order.paymentTiming === 'COD' ? 'Thu tiền khi giao (đơn cũ)' : 'Chuyển khoản VietQR'}</dd>
          <dt className="text-admin-muted">Trạng thái đơn</dt>
          <dd><StatusBadge>{ORDER_STATUS_BADGES[order.orderStatus as keyof typeof ORDER_STATUS_BADGES]?.label ?? 'Chưa xác định'}</StatusBadge></dd>
          <dt className="text-admin-muted">Trạng thái thanh toán</dt>
          <dd><StatusBadge tone={order.paymentStatus === 'PAID' ? 'success' : 'warning'}>{PAYMENT_STATUS_BADGES[order.paymentStatus as keyof typeof PAYMENT_STATUS_BADGES]?.label ?? 'Chưa xác định'}</StatusBadge></dd>
          <dt className="font-medium text-admin-text">Tổng tiền đơn hàng</dt>
          <dd className="font-semibold tabular-nums text-admin-text">{formatVND(order.grandTotal)}</dd>
          {order.shipment && (
            <>
              <dt className="text-admin-muted">Bàn giao vận chuyển</dt><dd>{formatAdminTime(order.shipment.shippedAt)}</dd>
              {order.shipment.carrierName && <><dt className="text-admin-muted">Đơn vị vận chuyển</dt><dd className="break-words">{order.shipment.carrierName}</dd></>}
              {order.shipment.trackingNumber && <><dt className="text-admin-muted">Mã vận đơn</dt><dd className="break-all font-mono">{order.shipment.trackingNumber}</dd></>}
              {order.shipment.deliveredAt && <><dt className="text-admin-muted">Khách nhận hàng</dt><dd>{formatAdminTime(order.shipment.deliveredAt)}</dd></>}
            </>
          )}
        </dl>

        {order.returnRequest && (
          <section aria-labelledby="admin-return-request-title" className="space-y-3 rounded-md border border-admin-warning-border bg-admin-warning-soft p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="admin-return-request-title" className="text-sm font-semibold text-admin-text">Yêu cầu hoàn hàng</h3>
              <StatusBadge tone={order.returnRequest.status === 'REFUNDED' ? 'success' : 'warning'}>
                {order.returnRequest.status === 'REQUESTED' ? 'Chờ nhận hàng' : order.returnRequest.status === 'RETURN_RECEIVED' ? 'Đã nhận, chờ ghi hoàn' : 'Đã ghi nhận hoàn'}
              </StatusBadge>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-6 text-admin-secondary">{order.returnRequest.reason}</p>
            <dl className="grid gap-y-2 text-xs sm:grid-cols-[150px_1fr]">
              <dt className="text-admin-muted">Khách gửi lúc</dt><dd className="text-admin-text">{formatAdminTime(order.returnRequest.requestedAt)}</dd>
              {order.returnRequest.receivedAt && <><dt className="text-admin-muted">Admin nhận hàng</dt><dd className="text-admin-text">{formatAdminTime(order.returnRequest.receivedAt)}</dd></>}
              {order.returnRequest.refundedAt && (
                <>
                  <dt className="text-admin-muted">Ghi nhận chuyển khoản</dt><dd className="text-admin-text">{formatAdminTime(order.returnRequest.refundedAt)}</dd>
                  <dt className="text-admin-muted">Số tiền đã chuyển</dt><dd className="font-medium tabular-nums text-admin-text">{formatVND(order.returnRequest.refundedAmount ?? 0)}</dd>
                  <dt className="text-admin-muted">Mã giao dịch</dt><dd className="break-all font-mono text-admin-text">{order.returnRequest.transactionReference || 'Chưa ghi nhận'}</dd>
                </>
              )}
            </dl>
            {canProcessReturns && order.returnRequest.status === 'REQUESTED' && (
              <div className="space-y-2 border-t border-admin-warning-border pt-3">
                <p className="text-xs leading-5 text-admin-secondary">Chỉ bấm sau khi xưởng đã nhận lại và kiểm tra sản phẩm.</p>
                <Button variant="primary" disabled={busy} onClick={() => void onReturnAction(order.orderNumber, { action: 'RECEIVE' })}>
                  {busy ? 'Đang lưu…' : 'Đã nhận lại và kiểm hàng'}
                </Button>
              </div>
            )}
            {canProcessReturns && order.returnRequest.status === 'RETURN_RECEIVED' && (
              <form
                className="space-y-3 border-t border-admin-warning-border pt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void onReturnAction(order.orderNumber, {
                    action: 'REFUND',
                    amount: Number(activeRefundForm.amount),
                    transactionReference: activeRefundForm.transactionReference.trim(),
                  });
                }}
              >
                <p className="text-xs leading-5 text-admin-secondary">Chuyển khoản ngoài hệ thống trước, rồi nhập đúng số tiền và mã giao dịch để lưu lịch sử.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="return-refund-amount" className="block text-xs font-medium text-admin-secondary">Số tiền đã chuyển (VND)</label>
                    <input id="return-refund-amount" type="number" min="1" step="1" required value={activeRefundForm.amount} onChange={(e) => setRefundForm({ ...activeRefundForm, amount: e.target.value })} className="min-h-10 w-full rounded-md border border-admin-border bg-admin-surface px-3 text-sm tabular-nums text-admin-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent" />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="return-refund-reference" className="block text-xs font-medium text-admin-secondary">Mã giao dịch chuyển khoản</label>
                    <input id="return-refund-reference" type="text" maxLength={120} required value={activeRefundForm.transactionReference} onChange={(e) => setRefundForm({ ...activeRefundForm, transactionReference: e.target.value })} className="min-h-10 w-full rounded-md border border-admin-border bg-admin-surface px-3 text-sm text-admin-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent" />
                  </div>
                </div>
                <Button type="submit" variant="primary" disabled={busy || !Number.isSafeInteger(Number(activeRefundForm.amount)) || Number(activeRefundForm.amount) <= 0 || !activeRefundForm.transactionReference.trim()}>
                  {busy ? 'Đang lưu…' : 'Đã chuyển, ghi nhận hoàn tiền'}
                </Button>
              </form>
            )}
          </section>
        )}

        {canProcessReturns && order.paymentTiming === 'PREPAID' && canCancelPaidOrder(order) && (
          <section className="space-y-3 rounded-md border border-admin-warning-border bg-admin-warning-soft p-4">
            <h3 className="text-sm font-semibold">Hủy đơn đã thanh toán</h3>
            {order.activeWorkshopJob ? (
              <p className="text-sm text-admin-secondary">Đơn còn mẻ đang mở. Xử lý mẻ ở bàn sản xuất trước khi hoàn tiền.</p>
            ) : order.payment?.verificationStatus === 'VERIFIED' && (
              <details className="space-y-3">
                <summary className="cursor-pointer text-sm text-admin-text">Ghi nhận hoàn toàn bộ {formatVND(order.payment.amount)}</summary>
                <form
                  key={order.orderNumber}
                  className="space-y-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const fields = new FormData(event.currentTarget);
                    void onReturnAction(order.orderNumber, {
                      action: 'CANCEL_AND_REFUND',
                      amount: order.payment!.amount,
                      reason: String(fields.get('reason')).trim(),
                      transactionReference: String(fields.get('transactionReference')).trim(),
                    });
                  }}
                >
                  <p className="text-xs leading-5 text-admin-secondary">Kiểm tra đơn chưa giao cho bên vận chuyển. Chuyển khoản hoàn trong ứng dụng ngân hàng rồi ghi lại giao dịch tại đây.</p>
                  <label className="block space-y-1 text-sm">
                    <span>Lý do hủy</span>
                    <textarea name="reason" required maxLength={2000} rows={2} className="w-full rounded-md border border-admin-border bg-admin-surface p-2" />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>Mã giao dịch hoàn tiền</span>
                    <input name="transactionReference" required maxLength={120} className="w-full rounded-md border border-admin-border bg-admin-surface p-2" />
                  </label>
                  <Button type="submit" variant="danger" disabled={busy}>Đã chuyển khoản, ghi nhận và hủy đơn</Button>
                </form>
              </details>
            )}
          </section>
        )}

        {order.cancellationRefund && (
          <section className="space-y-1 rounded-md border border-admin-border p-4 text-sm">
            <h3 className="font-semibold">Đã hủy và hoàn {formatVND(order.cancellationRefund.amount)}</h3>
            <p className="break-words text-admin-secondary">{order.cancellationRefund.reason}</p>
            <p className="break-all font-mono text-admin-secondary">{order.cancellationRefund.transactionReference}</p>
          </section>
        )}

        {actionError && <p role="alert" className="text-sm text-admin-danger">{actionError}</p>}
        <footer className="flex justify-end border-t border-admin-border pt-3">
          <Button onClick={onClose}>Đóng</Button>
        </footer>
      </div>
    </Dialog>
  );
}
