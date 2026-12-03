'use client';
// Cụm nút thao tác theo trạng thái và vai trò cho từng dòng đơn hàng quản trị.

import { Eye, Trash2, XCircle } from 'lucide-react';
import type { RoleCode } from '../../../lib/auth-roles';
import type { ShippingHandoff } from '../../../contracts/orders';
import type { OrderItemAdmin } from '../admin.types';
import { shortOrderNumber } from '../../../lib/format';
import { Button } from '../ui';
import { orderCancellationReason, orderDeletionReason } from './order-helpers';

export interface OrderRowActionsProps {
  order: OrderItemAdmin;
  role: RoleCode;
  layout?: 'desktop' | 'mobile';
  updatingOrderNumber: string | null;
  deletingOrderNumber: string | null;
  onViewPayments: (orderNumber?: string) => void;
  onViewProduction: () => void;
  onOpenDetails: (order: OrderItemAdmin) => void;
  onUpdateStatus: (number: string, status: string, handoff?: ShippingHandoff) => Promise<boolean>;
  onRequestShip: (order: OrderItemAdmin) => void;
  onRequestCancel: (order: OrderItemAdmin) => void;
  onRequestDelete: (order: OrderItemAdmin) => void;
}

export function OrderRowActions({
  order,
  role,
  layout = 'desktop',
  updatingOrderNumber,
  deletingOrderNumber,
  onViewPayments,
  onViewProduction,
  onOpenDetails,
  onUpdateStatus,
  onRequestShip,
  onRequestCancel,
  onRequestDelete,
}: OrderRowActionsProps) {
  const isAdmin = role === 'ADMIN';
  const isUpdating = updatingOrderNumber === order.orderNumber;
  const isDeleting = deletingOrderNumber === order.orderNumber;
  const deleteReason = orderDeletionReason(order);
  const canShowCancel = order.orderStatus === 'PENDING_PAYMENT' && order.paymentStatus === 'UNPAID';
  const cancelReason = canShowCancel ? orderCancellationReason(order) : null;
  const shortCode = shortOrderNumber(order.orderNumber);

  return (
    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
      {isAdmin && order.orderStatus === 'PENDING_PAYMENT' && (
        <Button variant="primary" className="min-h-11" onClick={() => onViewPayments(order.orderNumber)}>
          Kiểm tra thanh toán
        </Button>
      )}
      <Button
        variant="quiet"
        className="min-h-11 px-3 text-sm"
        onClick={() => onOpenDetails(order)}
        aria-label={`${order.feedback ? 'Xem góp ý' : 'Xem chi tiết'} đơn ${shortCode}`}
      >
        <Eye aria-hidden="true" className="h-4 w-4" /> {order.feedback ? 'Xem góp ý' : 'Chi tiết'}
      </Button>
      {order.workshopManaged && ['CONFIRMED', 'IN_PRODUCTION'].includes(order.orderStatus) && (
        <Button variant="primary" className="min-h-11 px-3 text-sm" onClick={onViewProduction}>
          Xem bàn sản xuất
        </Button>
      )}
      {!order.workshopManaged && order.orderStatus === 'CONFIRMED' && isAdmin && (order.paymentStatus === 'PAID' || order.paymentTiming === 'COD') && (
        <Button
          variant="primary"
          className="min-h-11 px-3 text-sm"
          disabled={isUpdating}
          onClick={() => void onUpdateStatus(order.orderNumber, 'IN_PRODUCTION')}
        >
          {isUpdating ? 'Đang lưu…' : 'Đưa vào in'}
        </Button>
      )}
      {!order.workshopManaged && order.orderStatus === 'IN_PRODUCTION' && isAdmin && (
        <Button
          variant="primary"
          className="min-h-11 px-3 text-sm"
          disabled={isUpdating}
          onClick={() => void onUpdateStatus(order.orderNumber, 'READY_TO_SHIP')}
        >
          {isUpdating ? 'Đang lưu…' : 'Sẵn sàng giao'}
        </Button>
      )}
      {order.orderStatus === 'READY_TO_SHIP' && isAdmin && (
        <Button variant="primary" className="min-h-11 px-3 text-sm" disabled={isUpdating} onClick={() => onRequestShip(order)}>
          Bàn giao đơn vị vận chuyển
        </Button>
      )}
      {order.orderStatus === 'SHIPPED' && isAdmin && (
        <Button
          variant="primary"
          className="min-h-11 px-3 text-sm"
          disabled={isUpdating}
          onClick={() => void onUpdateStatus(order.orderNumber, 'COMPLETED')}
        >
          {isUpdating ? 'Đang lưu…' : 'Khách đã nhận hàng'}
        </Button>
      )}
      {isAdmin && (
        <details className="max-w-xs text-left">
          <summary className="min-h-11 cursor-pointer py-3 text-sm text-admin-muted">Thao tác khác</summary>
          <div className="space-y-2 pb-2">
            {canShowCancel && (
              <Button
                variant="secondary"
                className="min-h-11 px-3 text-sm"
                disabled={!!cancelReason || isUpdating || isDeleting}
                onClick={() => onRequestCancel(order)}
                aria-label={`Hủy đơn ${shortCode}`}
                title={cancelReason ?? 'Chuyển đơn sang Đã hủy (vẫn giữ trong danh sách)'}
              >
                <XCircle aria-hidden="true" className="h-4 w-4" /> Hủy đơn
              </Button>
            )}
            <Button
              variant="danger"
              className="min-h-11 px-3 text-sm"
              disabled={!!deleteReason || isDeleting || isUpdating}
              onClick={() => onRequestDelete(order)}
              aria-label={`Xóa đơn ${shortCode}`}
              aria-describedby={deleteReason ? `delete-order-reason-${layout}-${order.orderNumber}` : undefined}
              title={deleteReason ?? 'Xóa đơn khỏi danh sách quản trị'}
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" /> Xóa đơn
            </Button>
            {deleteReason && (
              <span id={`delete-order-reason-${layout}-${order.orderNumber}`} className="block text-xs leading-5 text-admin-muted">
                {deleteReason}
              </span>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
