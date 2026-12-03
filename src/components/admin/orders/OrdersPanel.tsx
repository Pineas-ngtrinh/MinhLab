'use client';
// Hiển thị danh sách đơn và mở các thao tác xem, hủy, giao hoặc xóa ẩn đơn.

import { useState } from 'react';
import type { RoleCode } from '../../../lib/auth-roles';
import type { ShippingHandoff } from '../../../contracts/orders';
import type { OrderItemAdmin } from '../admin.types';
import type { AdminList } from '../useAdminList';
import { ListPagination } from '../../common/ListPagination';
import { formatVND, shortOrderNumber } from '../../../lib/format';
import { Button, DataTable, Select, StatusBadge } from '../ui';
import {
  ORDER_QUICK_FILTERS,
  ORDER_STATUS_FILTERS,
  ORDER_STATUS_LABELS,
  RETURN_STATUS_LABELS,
  orderNextStep,
  orderStatusTone,
} from './order-helpers';
import { OrderRowActions } from './OrderRowActions';
import { CancelOrderDialog, DeleteOrderDialog, ShipOrderDialog } from './OrderConfirmDialogs';

export interface OrdersPanelProps {
  list: AdminList<OrderItemAdmin>;
  role: RoleCode;
  onViewPayments: (orderNumber?: string) => void;
  onViewProduction: () => void;
  actionError?: string;
  actions: {
    updatingOrderNumber: string | null;
    deletingOrderNumber: string | null;
    handleUpdateOrderStatus: (number: string, status: string, handoff?: ShippingHandoff) => Promise<boolean>;
    handleDeleteOrder: (number: string) => Promise<boolean>;
    setSelectedOrderDetails: (order: OrderItemAdmin) => void;
  };
}

export function OrdersPanel({
  list,
  role,
  actions,
  onViewPayments,
  onViewProduction,
  actionError,
}: OrdersPanelProps) {
  const {
    updatingOrderNumber,
    deletingOrderNumber,
    handleUpdateOrderStatus,
    handleDeleteOrder,
    setSelectedOrderDetails,
  } = actions;

  // Giữ đơn đang được chọn để mở đúng hộp thoại xác nhận.
  const [orderToDelete, setOrderToDelete] = useState<OrderItemAdmin | null>(null);
  const [orderToCancel, setOrderToCancel] = useState<OrderItemAdmin | null>(null);
  const [orderToShip, setOrderToShip] = useState<OrderItemAdmin | null>(null);
  const [shippingFailed, setShippingFailed] = useState(false);

  // Máy tính và điện thoại dùng chung cách xử lý nút của từng đơn.
  const renderActions = (order: OrderItemAdmin, layout: 'desktop' | 'mobile' = 'desktop') => (
    <OrderRowActions
      order={order}
      role={role}
      layout={layout}
      updatingOrderNumber={updatingOrderNumber}
      deletingOrderNumber={deletingOrderNumber}
      onViewPayments={onViewPayments}
      onViewProduction={onViewProduction}
      onOpenDetails={setSelectedOrderDetails}
      onUpdateStatus={handleUpdateOrderStatus}
      onRequestShip={(target) => { setShippingFailed(false); setOrderToShip(target); }}
      onRequestCancel={setOrderToCancel}
      onRequestDelete={setOrderToDelete}
    />
  );

  // Các cột của bảng; phần gọi API được truyền vào qua actions.
  const columns = [
    {
      key: 'order',
      label: 'Đơn hàng',
      sortValue: (order: OrderItemAdmin) => order.orderNumber,
      render: (order: OrderItemAdmin) => (
        <button
          type="button"
          onClick={() => setSelectedOrderDetails(order)}
          title={order.orderNumber}
          className="min-h-10 whitespace-nowrap rounded font-mono text-xs font-semibold text-admin-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
        >
          {shortOrderNumber(order.orderNumber)}
        </button>
      ),
    },
    {
      key: 'customer',
      label: 'Khách hàng',
      sortValue: (order: OrderItemAdmin) => order.customerName,
      render: (order: OrderItemAdmin) => (
        <div>
          <p className="font-medium">{order.customerName}</p>
          <p className="text-xs text-admin-muted">{order.customerPhone}</p>
        </div>
      ),
    },
    {
      key: 'items',
      label: 'Sản phẩm',
      sortValue: (order: OrderItemAdmin) => order.itemsCount,
      render: (order: OrderItemAdmin) => {
        if (!order.items?.length) {
          return <span className="text-admin-muted">{order.itemsCount} mặt hàng</span>;
        }
        return (
          <div className="min-w-36 max-w-xs space-y-1">
            <ul className="space-y-1">
              {order.items.slice(0, 2).map((item, index) => (
                <li key={index} className="flex items-baseline gap-2">
                  <span className="shrink-0 text-xs font-medium tabular-nums text-admin-muted">{item.quantity}×</span>
                  <span className="min-w-0 break-words font-medium text-admin-text">{item.itemName}</span>
                </li>
              ))}
            </ul>
            {order.items.length > 2 && (
              <button
                type="button"
                onClick={() => setSelectedOrderDetails(order)}
                className="min-h-9 text-xs text-admin-secondary underline underline-offset-4 hover:text-admin-text"
              >
                Xem thêm {order.items.length - 2} mặt hàng
              </button>
            )}
          </div>
        );
      },
    },
    {
      key: 'total',
      label: 'Tổng tiền',
      className: 'text-right',
      sortValue: (order: OrderItemAdmin) => order.grandTotal,
      render: (order: OrderItemAdmin) => <span className="whitespace-nowrap font-semibold tabular-nums">{formatVND(order.grandTotal)}</span>,
    },
    {
      key: 'status',
      label: 'Trạng thái',
      sortValue: (order: OrderItemAdmin) => order.orderStatus,
      render: (order: OrderItemAdmin) => (
        <div className="max-w-56 space-y-2">
          <StatusBadge tone={orderStatusTone(order.orderStatus)}>
            {ORDER_STATUS_LABELS[order.orderStatus] ?? 'Trạng thái khác'}
          </StatusBadge>
          <p className="text-xs leading-5 text-admin-secondary">{orderNextStep(order)}</p>
        </div>
      ),
    },
    {
      key: 'return',
      label: 'Hoàn hàng',
      sortValue: (order: OrderItemAdmin) => order.returnRequest?.status ?? '',
      render: (order: OrderItemAdmin) => order.returnRequest ? (
        <StatusBadge tone={order.returnRequest.status === 'REFUNDED' ? 'success' : 'warning'}>
          {RETURN_STATUS_LABELS[order.returnRequest.status]}
        </StatusBadge>
      ) : (
        <span className="text-admin-muted">—</span>
      ),
    },
    {
      key: 'actions',
      label: 'Xử lý đơn',
      className: 'text-right',
      render: (order: OrderItemAdmin) => renderActions(order, 'desktop'),
    },
  ];

  return (
    <section className="space-y-4" aria-labelledby="orders-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id="orders-title" className="text-xl font-semibold tracking-tight text-admin-text">Đơn hàng</h1>
          <p className="mt-1 text-xs text-admin-muted">{list.pagination.total.toLocaleString('vi-VN')} đơn hàng</p>
        </div>
        <Select id="order-status-filter" label="Lọc theo trạng thái" value={list.status} onChange={(e) => list.setFilter(e.target.value)}>
          {ORDER_STATUS_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </div>

      <details aria-label="Quy trình xử lý đơn hàng" className="hidden space-y-3 rounded-lg border border-admin-border bg-admin-surface p-4 lg:block">
        <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-admin-secondary">Hướng dẫn xử lý đơn</summary>
        <p className="text-sm leading-6 text-admin-secondary">
          Nhận đơn → Đối soát VietQR → Đưa vào in → Kiểm tra &amp; đóng gói → Bàn giao vận chuyển → Khách nhận hàng.
        </p>
        <p className="text-xs leading-5 text-admin-muted">
          Xác nhận tiền trong mục Thanh toán. Các nút bước tiếp theo xuất hiện trên từng đơn theo trạng thái và quyền tài khoản.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => onViewPayments()}>Đối soát thanh toán</Button>
          {role === 'ADMIN' && <Button onClick={onViewProduction}>Xem hàng đợi in</Button>}
        </div>
      </details>

      <div className="hidden flex-wrap gap-2 lg:flex" aria-label="Chọn nhanh trạng thái đơn">
        {ORDER_STATUS_FILTERS.filter(([v]) => (ORDER_QUICK_FILTERS as readonly string[]).includes(v)).map(([value, label]) => (
          <Button
            key={value}
            variant={list.status === value ? 'primary' : 'secondary'}
            className="min-h-11"
            aria-pressed={list.status === value}
            onClick={() => list.setFilter(value)}
          >
            {label}
          </Button>
        ))}
      </div>

      <DataTable
        mobileRow={(order) => (
          <article className="space-y-4">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <button type="button" onClick={() => setSelectedOrderDetails(order)} className="min-h-11 font-mono text-sm font-semibold underline">
                {shortOrderNumber(order.orderNumber)}
              </button>
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge tone={orderStatusTone(order.orderStatus)}>
                  {ORDER_STATUS_LABELS[order.orderStatus] || order.orderStatus}
                </StatusBadge>
                {order.returnRequest && (
                  <StatusBadge tone={order.returnRequest.status === 'REFUNDED' ? 'success' : 'warning'}>
                    {RETURN_STATUS_LABELS[order.returnRequest.status]}
                  </StatusBadge>
                )}
              </div>
            </header>
            <p className="text-sm text-admin-secondary">{order.customerName} · {order.customerPhone}</p>
            <ul className="space-y-1 text-sm">
              {order.items?.slice(0, 2).map((item, index) => <li key={index} className="break-words">{item.quantity} × {item.itemName}</li>)}
            </ul>
            {(order.items?.length ?? 0) > 2 && (
              <button type="button" className="min-h-11 text-sm text-admin-accent underline" onClick={() => setSelectedOrderDetails(order)}>
                Xem đủ {order.items?.length} mặt hàng
              </button>
            )}
            <p className="font-semibold tabular-nums">{formatVND(order.grandTotal)}</p>
            <p className="rounded-md bg-admin-subtle p-3 text-sm leading-6">
              <strong>Bước tiếp theo: </strong>{orderNextStep(order)}
            </p>
            {renderActions(order, 'mobile')}
          </article>
        )}
        columns={columns}
        rows={list.data}
        rowKey={(order) => order.orderNumber}
        loading={list.isLoading}
        error={list.error}
        emptyTitle="Không tìm thấy đơn hàng"
        emptyDescription="Hãy chọn trạng thái khác hoặc tìm theo tên khách hay mã đơn."
      />
      <ListPagination pagination={list.pagination} isLoading={list.isLoading} onPageChange={list.setPage} variant="admin" />

      {orderToShip && (
        <ShipOrderDialog
          order={orderToShip}
          busy={!!updatingOrderNumber}
          failed={shippingFailed}
          actionError={actionError}
          onClose={() => setOrderToShip(null)}
          onSubmit={(handoff) => {
            void handleUpdateOrderStatus(orderToShip.orderNumber, 'SHIPPED', handoff).then((ok) => {
              if (ok) setOrderToShip(null);
              else setShippingFailed(true);
            });
          }}
        />
      )}
      {orderToCancel && (
        <CancelOrderDialog
          order={orderToCancel}
          busy={updatingOrderNumber === orderToCancel.orderNumber}
          actionError={actionError}
          onClose={() => setOrderToCancel(null)}
          onConfirm={() => {
            void handleUpdateOrderStatus(orderToCancel.orderNumber, 'CANCELLED').then((ok) => {
              if (ok) setOrderToCancel(null);
            });
          }}
        />
      )}
      {orderToDelete && (
        <DeleteOrderDialog
          order={orderToDelete}
          busy={deletingOrderNumber === orderToDelete.orderNumber}
          actionError={actionError}
          onClose={() => setOrderToDelete(null)}
          onConfirm={() => {
            void handleDeleteOrder(orderToDelete.orderNumber).then((deleted) => {
              if (deleted) setOrderToDelete(null);
            });
          }}
        />
      )}
    </section>
  );
}
