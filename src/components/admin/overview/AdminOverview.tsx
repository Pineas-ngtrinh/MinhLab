'use client';
// Lấy thống kê từ server để hiển thị doanh thu, đơn hàng và biểu đồ cho Admin.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Download, RefreshCw } from 'lucide-react';
import type { AdminOverview as AdminOverviewData, AdminOverviewPeriod } from '../../../contracts/admin-overview';
import { formatVND } from '../../../lib/format';
import { Button, EmptyState, Select, StatusBadge, Toast } from '../ui';
import { OverviewChart } from './OverviewChart';
import { ORDER_STATUS_LABELS } from '../orders/order-helpers';
import { readApiResponse } from '../../../lib/read-api-response';

const PERIODS: Array<{ value: AdminOverviewPeriod; label: string }> = [
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: '12m', label: '12 tháng' },
];

const viNumber = new Intl.NumberFormat('vi-VN');

// Kiểm tra dữ liệu trả về có đủ các phần cần để hiển thị không.
function isOverview(value: unknown): value is AdminOverviewData {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<AdminOverviewData>;
  return typeof candidate.period === 'string' && typeof candidate.updatedAt === 'string' &&
    typeof candidate.metrics?.ordersInPeriod === 'number' && Array.isArray(candidate.trend) && Array.isArray(candidate.statuses);
}

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'info' {
  if (status === 'COMPLETED') return 'success';
  if (status === 'CANCELLED') return 'danger';
  if (status === 'PENDING_PAYMENT') return 'warning';
  if (status === 'IN_PRODUCTION' || status === 'CONFIRMED') return 'info';
  return 'neutral';
}

function statusBarClass(status: string): string {
  if (status === 'COMPLETED') return 'bg-admin-success';
  if (status === 'CANCELLED') return 'bg-admin-danger';
  if (status === 'PENDING_PAYMENT') return 'bg-admin-warning';
  if (status === 'IN_PRODUCTION' || status === 'CONFIRMED') return 'bg-admin-info';
  return 'bg-admin-secondary';
}

export interface AdminOverviewProps {
  onOpenOrders: () => void;
  onOpenPayments?: () => void;
}

export function AdminOverview({ onOpenOrders, onOpenPayments }: AdminOverviewProps) {
  const [period, setPeriod] = useState<AdminOverviewPeriod>('30d');
  const [chartMetric, setChartMetric] = useState<'revenue' | 'orders'>('revenue');
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  // Đổi kỳ hoặc bấm làm mới thì tính là một lượt tải khác.
  const requestKey = `${period}:${revision}`;
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [settledRequestKey, setSettledRequestKey] = useState('');
  const [error, setError] = useState('');
  const loading = settledRequestKey !== requestKey;

  useEffect(() => {
    // Hủy lượt tải cũ khi đổi kỳ hoặc rời khỏi trang.
    const controller = new AbortController();
    fetch(`/api/admin/overview?period=${period}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await readApiResponse<unknown>(response);
        if (!response.ok || !body.success || !isOverview(body.data)) {
          throw new Error(!body.success ? body.error : 'Không tải được số liệu tổng quan. Vui lòng thử lại.');
        }
        if (controller.signal.aborted) return;
        setData(body.data);
        setSelectedBucketKey(null);
        setError('');
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof TypeError ? 'Không thể kết nối máy chủ. Hãy kiểm tra mạng rồi thử lại.' : cause instanceof Error ? cause.message : 'Không tải được số liệu tổng quan.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setSettledRequestKey(requestKey); });
    return () => controller.abort();
  }, [period, requestKey]);

  // Dùng số liệu server đã tính; phía giao diện chỉ định dạng để hiển thị.
  const statusMax = Math.max(1, ...((data?.statuses ?? []).map((item) => item.count)));
  const netRevenue = data ? (data.metrics.netRevenueVnd ?? data.metrics.confirmedPaymentsVnd) : 0;
  const refunded = data?.metrics.refundedVnd ?? 0;
  const periodLabel = PERIODS.find((item) => item.value === period)?.label ?? '';

  return (
    <section className="space-y-5" aria-labelledby="overview-title">
      <header className="flex flex-col justify-between gap-4 border-b border-admin-border pb-4 xl:flex-row xl:items-end">
        <div>
          <h1 id="overview-title" className="text-xl font-semibold tracking-tight text-admin-text">Tổng quan cửa hàng & doanh thu</h1>
          <p className="mt-1 text-sm text-admin-secondary">Theo dõi doanh thu đã xác nhận, số đơn mới, giao dịch chờ đối soát và tiến độ sản xuất.</p>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2 sm:flex sm:flex-wrap">
          <Select id="overview-period" label="Khoảng thời gian" value={period} onChange={(event) => setPeriod(event.target.value as AdminOverviewPeriod)}>
            {PERIODS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </Select>
          <a href={`/api/admin/overview/export?period=${period}`} title="Tệp thống kê có thể mở bằng Excel" className="inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-admin-border bg-admin-surface px-2 text-xs font-medium text-admin-text hover:bg-admin-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent focus-visible:ring-offset-2 sm:px-3 sm:text-sm">
            <Download aria-hidden="true" className="h-4 w-4" /> Xuất báo cáo
          </a>
          <Button variant="secondary" onClick={() => setRevision((value) => value + 1)} disabled={loading} aria-label="Làm mới tổng quan" title="Làm mới tổng quan" className="min-h-10 px-2.5">
            <RefreshCw aria-hidden="true" className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </header>

      {error && <Toast tone="danger" message={error} />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-busy={loading}>
        <Metric tone="success" title="Doanh thu đã xác nhận" value={data ? formatVND(netRevenue) : '—'} note={refunded > 0 ? `Đã trừ hoàn tiền ${formatVND(refunded)}` : 'Thanh toán đã đối soát trong kỳ'} />
        <Metric tone="info" title="Đơn hàng mới" value={data ? viNumber.format(data.metrics.ordersInPeriod) : '—'} note="Không tính đơn đã lưu trữ" />
        <Metric tone="warning" title="Giao dịch chờ đối soát" value={data ? viNumber.format(data.metrics.pendingPaymentReviews) : '—'} note="Khách đã báo chuyển khoản" />
        <Metric tone="info" title="Đơn đang sản xuất" value={data ? viNumber.format(data.metrics.activeProductionOrders) : '—'} note="Đang xử lý tại xưởng" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
        <OverviewChart
          data={data}
          loading={loading}
          period={period}
          periodLabel={periodLabel}
          chartMetric={chartMetric}
          onChartMetricChange={setChartMetric}
          selectedBucketKey={selectedBucketKey}
          onSelectBucket={setSelectedBucketKey}
          netRevenue={netRevenue}
        />

        <section className="rounded-md border border-admin-border bg-admin-surface p-4 sm:p-5" aria-labelledby="order-status-title">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="order-status-title" className="text-sm font-semibold text-admin-text">Trạng thái đơn hàng hiện tại</h2>
              <p className="mt-1 text-xs text-admin-muted">Tính trên toàn bộ đơn đang hoạt động (không tính đơn đã lưu trữ).</p>
            </div>
            <Button variant="quiet" onClick={onOpenOrders} className="min-h-8 px-1.5 text-admin-accent">Xem đơn <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></Button>
          </div>
          {data?.statuses.length ? (
            <ul className="mt-4 space-y-3">
              {data.statuses.map((item) => (
                <li key={item.status} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <StatusBadge tone={statusTone(item.status)}>{ORDER_STATUS_LABELS[item.status] ?? 'Trạng thái khác'}</StatusBadge>
                    <span className="font-medium tabular-nums text-admin-text">{viNumber.format(item.count)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded bg-admin-subtle">
                    <div className={`h-full rounded ${statusBarClass(item.status)}`} style={{ width: `${Math.max(4, item.count / statusMax * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Chưa có đơn hàng" />
          )}
        </section>
      </div>

      <section aria-label="Việc cần làm" className="space-y-3 pt-1">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-admin-muted">Bắt đầu xử lý công việc</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <button type="button" onClick={onOpenPayments ?? onOpenOrders} className="min-h-24 space-y-1.5 rounded-lg border border-admin-accent/40 bg-admin-accent-soft p-4 text-left focus-visible:ring-2 focus-visible:ring-admin-accent">
            <span className="block font-semibold text-admin-accent">Kiểm tra thanh toán →</span>
            <span className="block text-sm text-admin-secondary">{data ? `${data.metrics.pendingPaymentReviews} giao dịch chờ đối soát` : 'Mở giao dịch cần kiểm tra'}</span>
          </button>
          <Link href="/yeu-cau-in" className="min-h-24 space-y-1.5 rounded-lg border border-admin-border bg-admin-surface p-4 focus-visible:ring-2 focus-visible:ring-admin-accent">
            <span className="block font-semibold">Yêu cầu in & báo giá →</span>
            <span className="block text-sm text-admin-secondary">Xem file 3D khách gửi, soạn báo giá hoặc từ chối/xóa phiếu lỗi.</span>
          </Link>
          <Link href="/admin/san-xuat" className="min-h-24 space-y-1.5 rounded-lg border border-admin-border bg-admin-surface p-4 text-left focus-visible:ring-2 focus-visible:ring-admin-accent">
            <span className="block font-semibold">Duyệt kế hoạch & in →</span>
            <span className="block text-sm text-admin-secondary">Mở thẳng quy trình 4 bước: gom mẻ, in/QC, đóng gói và giao hàng.</span>
          </Link>
          <button type="button" onClick={onOpenOrders} className="min-h-24 space-y-1.5 rounded-lg border border-admin-border bg-admin-surface p-4 text-left focus-visible:ring-2 focus-visible:ring-admin-accent">
            <span className="block font-semibold">Xử lý đơn & giao hàng →</span>
            <span className="block text-sm text-admin-secondary">Xem sản phẩm, tiến độ và bước tiếp theo.</span>
          </button>
        </div>
      </section>

      <section className="border-t border-admin-border pt-4" aria-labelledby="quick-actions-title">
        <h2 id="quick-actions-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-admin-muted">Truy cập nhanh</h2>
        <div className="grid gap-x-5 sm:grid-cols-2 xl:grid-cols-4">
          <Shortcut asButton onClick={onOpenOrders} title="Xử lý đơn hàng" detail="Cập nhật trạng thái và giao hàng" />
          <Shortcut href="/admin/san-pham" title="Quản lý sản phẩm" detail="Hình ảnh, biến thể và định mức" />
          <Shortcut href="/admin/san-xuat" title="Kế hoạch sản xuất" detail="Kế hoạch in, công việc và kiểm tra chất lượng" />
          <Shortcut href="/admin/nhan-su" title="Quyền nhân viên" detail="Quản lý quyền truy cập xưởng" />
        </div>
      </section>
    </section>
  );
}

function Metric({ title, value, note, tone }: { title: string; value: string; note: string; tone: 'info' | 'success' | 'warning' }) {
  const tones = {
    info: { border: 'border-t-admin-info', text: 'text-admin-info' },
    success: { border: 'border-t-admin-success', text: 'text-admin-success' },
    warning: { border: 'border-t-admin-warning', text: 'text-admin-warning' },
  };
  return (
    <article className={`min-w-0 rounded-md border border-t-2 border-admin-border bg-admin-surface p-3 sm:p-4 ${tones[tone].border}`}>
      <h2 className="text-xs font-medium text-admin-secondary">{title}</h2>
      <p className={`mt-2 text-base font-semibold leading-6 tracking-tight tabular-nums min-[360px]:text-lg sm:text-2xl ${tones[tone].text}`}>{value}</p>
      <p className="mt-1 text-xs text-admin-muted">{note}</p>
    </article>
  );
}

function Shortcut({ title, detail, href, onClick, asButton = false }: { title: string; detail: string; href?: string; onClick?: () => void; asButton?: boolean }) {
  const className = 'group flex min-h-[60px] items-center justify-between gap-3 border-b border-admin-border py-3 text-left transition-colors hover:text-admin-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent';
  const content = (
    <>
      <span>
        <span className="block text-sm font-medium text-admin-text">{title}</span>
        <span className="mt-1 block text-xs text-admin-muted">{detail}</span>
      </span>
      <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-admin-accent transition-transform group-hover:translate-x-0.5" />
    </>
  );
  if (asButton) return <button type="button" onClick={onClick} className={className}>{content}</button>;
  return <Link href={href ?? '/admin'} className={className}>{content}</Link>;
}
