'use client';
// Bảng hàng đợi chế tác rút gọn cho xưởng xem các đơn đã thanh toán đang chờ/đang in.

import Link from 'next/link';
import { useRef, useState } from 'react';
import { usePaginatedList } from '../../hooks/usePaginatedList';
import { ListPagination } from '../common/ListPagination';
import { shortOrderNumber } from '../../lib/format';
import type { ProductionQueueItem } from '../../contracts/workshop';
import type { RoleCode } from '../../lib/auth-roles';
import { ProductionDecisionInbox } from './production/ProductionDecisionInbox';
import { Button, EmptyState, Select, StatusBadge, Toast } from './ui';

interface ProductionQueueProps {
  scope: string;
  role: RoleCode;
}
export function ProductionQueue({ scope, role }: ProductionQueueProps) {
  const queue = usePaginatedList<ProductionQueueItem>('/api/workshop/orders', true, scope);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const lock = useRef(false);
  async function complete(number: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(number);
    setError('');
    try {
      const response = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: number, newStatus: 'READY_TO_SHIP' }),
      });
      const body: { success?: boolean; error?: string } = await response.json();
      if (!response.ok || !body.success)
        throw new Error(body.error || 'Không thể cập nhật đơn hàng.');
      queue.reload();
    } catch (cause) {
      setError(cause instanceof TypeError ? 'Không thể kết nối máy chủ. Hãy kiểm tra mạng rồi thử lại.' : cause instanceof Error ? cause.message : 'Không thể cập nhật đơn hàng.');
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }
  return (
    <section className="min-w-0 space-y-5" aria-label="Hàng đợi in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Kế hoạch & tiến độ in</h1>
          <p className="mt-1 text-sm text-[#A5ADB8]">Duyệt phương án gom mẻ và theo dõi tiến độ bàn giao.</p>
        </div>
        <Link href="/admin/san-xuat" className="inline-flex min-h-11 items-center justify-center rounded-md bg-admin-accent px-4 py-2.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-admin-accent">
          Mở bàn sản xuất & QC →
        </Link>
      </div>
      <ProductionDecisionInbox role={role} />
      <div className="flex flex-wrap items-end gap-3">
          <Select label="Trạng thái"
            id="production-status"
            aria-label="Trạng thái"
            value={queue.status === 'ALL' ? 'IN_PRODUCTION' : queue.status}
            onChange={(event) => queue.setFilter(event.target.value)}
          >
            <option value="IN_PRODUCTION">Đang sản xuất</option>
            <option value="READY_TO_SHIP">Sẵn sàng giao</option>
          </Select>
        <Button onClick={queue.reload} disabled={queue.isLoading}>
          Làm mới
        </Button>
      </div>
      {(queue.error || error) && (
        <Toast tone="danger" message={error || queue.error} />
      )}
      {queue.isLoading ? (
        <p role="status" className="py-8 text-sm text-[#A5ADB8]">
          Đang tải hàng đợi in…
        </p>
      ) : queue.data.length === 0 ? (
        <EmptyState title="Không có đơn hàng ở trạng thái này" description="Đổi bộ lọc để xem các đơn đang sản xuất hoặc sẵn sàng giao." />
      ) : (
        <ul className="divide-y divide-admin-border rounded-lg border border-admin-border bg-admin-surface">
          {queue.data.map((order) => (
            <li key={order.orderNumber} className="grid gap-4 p-4 xl:grid-cols-[150px_1fr_auto] xl:items-start">
              <div className="space-y-2"><h2 className="font-mono text-sm font-semibold text-admin-text" title={order.orderNumber}>Đơn {shortOrderNumber(order.orderNumber)}</h2><StatusBadge tone={order.status === 'IN_PRODUCTION' ? 'accent' : 'success'}>{order.status === 'IN_PRODUCTION' ? 'Đang sản xuất' : 'Sẵn sàng giao'}</StatusBadge></div>
              <ul className="space-y-2 text-sm text-admin-secondary">
                {order.items.map((item, index) => (
                  <li key={index}>
                    {item.name} · SL {item.quantity}
                    {item.material ? ` · ${item.material}` : ''}
                    {item.color ? ` · ${item.color}` : ''}
                  </li>
                ))}
              </ul>
              {order.status === 'IN_PRODUCTION' && (
                order.workshopManaged ? (
                  <Link href="/admin/san-xuat" className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-admin-border bg-admin-surface px-4 py-2 text-sm font-medium text-admin-accent hover:bg-admin-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent xl:w-auto">
                    Cập nhật tại bàn sản xuất →
                  </Link>
                ) : (
                  <Button variant="primary" className="min-h-11 w-full xl:w-auto"
                    disabled={Boolean(busy)}
                    onClick={() => void complete(order.orderNumber)}
                  >
                    {busy === order.orderNumber
                      ? 'Đang lưu…'
                      : 'Hoàn tất kiểm tra, chuyển đóng gói'}
                  </Button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      <ListPagination
        variant="admin"
        pagination={queue.pagination}
        isLoading={queue.isLoading}
        onPageChange={queue.setPage}
      />
    </section>
  );
}
