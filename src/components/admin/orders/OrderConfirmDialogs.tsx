'use client';
// Các hộp thoại xác nhận bàn giao vận chuyển, hủy đơn chưa thanh toán và ẩn đơn khỏi danh sách quản trị.

import type { ShippingHandoff } from '../../../contracts/orders';
import type { OrderItemAdmin } from '../admin.types';
import { Button, Dialog } from '../ui';

export function ShipOrderDialog({
  order,
  busy,
  failed,
  actionError,
  onClose,
  onSubmit,
}: {
  order: OrderItemAdmin;
  busy: boolean;
  failed: boolean;
  actionError?: string;
  onClose: () => void;
  onSubmit: (handoff: ShippingHandoff) => void;
}) {
  return (
    <Dialog open title="Bàn giao đơn cho bên vận chuyển" onClose={() => { if (!busy) onClose(); }}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          onSubmit({
            carrierName: String(fields.get('carrierName')).trim(),
            trackingNumber: String(fields.get('trackingNumber')).trim(),
          });
        }}
      >
        <p className="text-sm text-admin-secondary">
          Xác nhận sau khi kiện hàng {order.orderNumber} đã được bàn giao. Khách có thể xem thông tin vận chuyển nếu bạn điền bên dưới.
        </p>
        <label className="block space-y-1 text-sm">
          <span>Đơn vị vận chuyển</span>
          <input name="carrierName" maxLength={120} className="w-full rounded-md border border-admin-border bg-admin-surface p-2" />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Mã vận đơn</span>
          <input name="trackingNumber" maxLength={120} className="w-full rounded-md border border-admin-border bg-admin-surface p-2" />
        </label>
        {failed && <p role="alert" className="text-sm text-admin-danger">{actionError || 'Chưa lưu được vận đơn.'}</p>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-admin-border pt-3">
          <Button type="button" disabled={busy} onClick={onClose}>Quay lại</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Xác nhận đã bàn giao'}</Button>
        </footer>
      </form>
    </Dialog>
  );
}

export function CancelOrderDialog({
  order,
  busy,
  actionError,
  onClose,
  onConfirm,
}: {
  order: OrderItemAdmin;
  busy: boolean;
  actionError?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open title="Hủy đơn hàng chưa thanh toán?" onClose={() => { if (!busy) onClose(); }}>
      <div className="space-y-4">
        <p className="text-sm text-admin-secondary">
          Đơn <span className="font-mono font-medium text-admin-text">{order.orderNumber}</span> sẽ chuyển sang trạng thái <strong>Đã hủy</strong> và vẫn hiển thị trong danh sách đơn hàng để tiện tra cứu lịch sử.
        </p>
        <p className="text-xs leading-5 text-admin-muted">
          Nếu bạn muốn ẩn hẳn đơn khỏi danh sách quản trị, hãy dùng nút Xóa đơn.
        </p>
        {actionError && <p role="alert" className="text-sm text-admin-danger">{actionError}</p>}
        <footer className="flex justify-end gap-2 border-t border-admin-border pt-3">
          <Button disabled={busy} onClick={onClose}>Quay lại</Button>
          <Button variant="danger" disabled={busy} onClick={onConfirm}>{busy ? 'Đang hủy…' : 'Xác nhận hủy đơn'}</Button>
        </footer>
      </div>
    </Dialog>
  );
}

export function DeleteOrderDialog({
  order,
  busy,
  actionError,
  onClose,
  onConfirm,
}: {
  order: OrderItemAdmin;
  busy: boolean;
  actionError?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open title="Xóa đơn khỏi danh sách quản trị?" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-admin-secondary">
          Đơn <span className="font-mono font-medium text-admin-text">{order.orderNumber}</span> chưa thanh toán. Hệ thống sẽ hủy đơn nếu cần rồi ẩn đơn khỏi danh sách quản trị.
        </p>
        <p className="text-xs leading-5 text-admin-muted">
          Lịch sử đơn hàng và thanh toán vẫn được lưu. Đơn đã bàn giao, hoàn tất, đã thanh toán hoặc đang có phân công sản xuất không thể xóa.
        </p>
        {actionError && <p role="alert" className="text-sm text-admin-danger">{actionError}</p>}
        <footer className="flex justify-end gap-2 border-t border-admin-border pt-3">
          <Button disabled={busy} onClick={onClose}>Quay lại</Button>
          <Button variant="danger" disabled={busy} onClick={onConfirm}>{busy ? 'Đang xóa…' : 'Xóa đơn'}</Button>
        </footer>
      </div>
    </Dialog>
  );
}
