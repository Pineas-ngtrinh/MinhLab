'use client';
// Biểu đồ cột doanh thu đã xác nhận / số lượng đơn hàng trong kỳ của trang tổng quan quản trị.

import type { AdminOverview as AdminOverviewData, AdminOverviewPeriod } from '../../../contracts/admin-overview';
import { formatVND } from '../../../lib/format';
import { EmptyState } from '../ui';

const CHART_PLOT_PX = 128;
const viNumber = new Intl.NumberFormat('vi-VN');

function formatCompactVnd(value: number): string {
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `${m >= 10 ? Math.round(m) : m.toFixed(1).replace('.0', '').replace('.', ',')}tr`;
  }
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

export interface OverviewChartProps {
  data: AdminOverviewData | null;
  loading: boolean;
  period: AdminOverviewPeriod;
  periodLabel: string;
  chartMetric: 'revenue' | 'orders';
  onChartMetricChange: (metric: 'revenue' | 'orders') => void;
  selectedBucketKey: string | null;
  onSelectBucket: (key: string) => void;
  netRevenue: number;
}

export function OverviewChart({
  data,
  loading,
  period,
  periodLabel,
  chartMetric,
  onChartMetricChange,
  selectedBucketKey,
  onSelectBucket,
  netRevenue,
}: OverviewChartProps) {
  const trend = data?.trend ?? [];
  const maxRevenue = Math.max(1, ...trend.map((item) => item.revenueVnd ?? 0));
  const maxOrders = Math.max(1, ...trend.map((item) => item.orderCount));
  const maxChartVal = chartMetric === 'revenue' ? maxRevenue : maxOrders;
  const hasAnyChartValue = trend.some((item) => (chartMetric === 'revenue' ? (item.revenueVnd ?? 0) : item.orderCount) > 0);
  const lastIdx = Math.max(0, trend.length - 1);
  const visibleLabels = new Set([0, Math.floor(lastIdx / 3), Math.floor((lastIdx * 2) / 3), lastIdx]);
  const selectedBucket =
    trend.find((item) => item.key === selectedBucketKey)
    ?? [...trend].reverse().find((item) => (chartMetric === 'revenue' ? (item.revenueVnd ?? 0) : item.orderCount) > 0)
    ?? null;

  return (
    <section className="rounded-md border border-admin-border bg-admin-surface p-4 sm:p-5" aria-labelledby="overview-chart-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="overview-chart-title" className="text-sm font-semibold text-admin-text">
            {chartMetric === 'revenue' ? 'Biểu đồ doanh thu đã xác nhận (VND)' : 'Biểu đồ số lượng đơn hàng'}
          </h2>
          <p className="mt-1 text-xs text-admin-muted">
            Theo {period === '12m' ? 'tháng' : 'ngày'} · giờ Việt Nam ({periodLabel})
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-md border border-admin-border bg-admin-canvas p-1" role="tablist" aria-label="Chọn loại biểu đồ">
          <button
            type="button"
            role="tab"
            aria-selected={chartMetric === 'revenue'}
            onClick={() => onChartMetricChange('revenue')}
            className={`min-h-8 rounded px-2.5 text-xs font-medium transition-colors ${chartMetric === 'revenue' ? 'bg-admin-success-soft text-admin-success' : 'text-admin-secondary hover:text-admin-text'}`}
          >
            Doanh thu
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={chartMetric === 'orders'}
            onClick={() => onChartMetricChange('orders')}
            className={`min-h-8 rounded px-2.5 text-xs font-medium transition-colors ${chartMetric === 'orders' ? 'bg-admin-info-soft text-admin-info' : 'text-admin-secondary hover:text-admin-text'}`}
          >
            Số đơn
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="mt-5 h-48 animate-pulse rounded-md bg-admin-subtle motion-reduce:animate-none" role="status">Đang tải biểu đồ…</div>
      ) : trend.length > 0 ? (
        <div className="mt-5" role="img" aria-label={chartMetric === 'revenue' ? 'Biểu đồ doanh thu theo thời gian' : 'Biểu đồ số đơn theo thời gian'}>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <div className="flex h-[176px] flex-col justify-between pb-1 text-right text-[10px] tabular-nums text-admin-muted">
              <span>{hasAnyChartValue ? (chartMetric === 'revenue' ? formatCompactVnd(maxChartVal) : viNumber.format(maxChartVal)) : '0'}</span>
              <span>{hasAnyChartValue ? (chartMetric === 'revenue' ? formatCompactVnd(Math.round(maxChartVal / 2)) : viNumber.format(Math.round(maxChartVal / 2))) : ''}</span>
              <span>0</span>
            </div>
            <div className="relative flex h-[176px] items-stretch gap-1 border-b border-l border-admin-border px-2 pt-5">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-admin-border/50" />
              {trend.map((item, index) => {
                const value = chartMetric === 'revenue' ? (item.revenueVnd ?? 0) : item.orderCount;
                const barPx = value > 0 ? Math.max(10, Math.round((value / maxChartVal) * CHART_PLOT_PX)) : 0;
                const isSelected = selectedBucket?.key === item.key;
                const barColor = chartMetric === 'revenue'
                  ? (isSelected ? 'bg-[#B2E3B9]' : 'bg-admin-success group-hover:bg-[#B2E3B9]')
                  : (isSelected ? 'bg-[#B9D8F0]' : 'bg-admin-info group-hover:bg-[#B9D8F0]');
                const tooltip = `${item.label}: ${formatVND(item.revenueVnd ?? 0)} · ${item.orderCount} đơn`;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={tooltip}
                    onClick={() => onSelectBucket(item.key)}
                    className="group relative flex min-w-0 flex-1 flex-col items-center justify-end focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-admin-accent"
                  >
                    {value > 0 && (trend.length <= 12 || value === maxChartVal || isSelected) && (
                      <span aria-hidden="true" className={`mb-1 whitespace-nowrap text-[10px] font-medium tabular-nums ${chartMetric === 'revenue' ? 'text-admin-success' : 'text-admin-info'}`}>
                        {chartMetric === 'revenue' ? formatCompactVnd(value) : value}
                      </span>
                    )}
                    <span className={`block w-full rounded-t-sm transition-colors duration-150 ${barColor}`} style={{ height: `${barPx}px` }} />
                    <span className="sr-only">{tooltip}</span>
                    {visibleLabels.has(index) && (
                      <span aria-hidden="true" className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] tabular-nums text-admin-muted">
                        {item.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-9 flex flex-wrap items-center justify-between gap-2 border-t border-admin-border/60 pt-3 text-xs text-admin-muted">
            <span>
              {selectedBucket
                ? `Mốc ${selectedBucket.label}: ${formatVND(selectedBucket.revenueVnd ?? 0)} · ${viNumber.format(selectedBucket.orderCount)} đơn`
                : !hasAnyChartValue
                  ? (chartMetric === 'revenue' ? 'Chưa có khoản thanh toán nào được xác nhận trong khoảng thời gian này.' : 'Chưa có đơn hàng trong khoảng thời gian này.')
                  : `${formatVND(netRevenue)} · ${viNumber.format(data?.metrics.ordersInPeriod ?? 0)} đơn trong kỳ`}
            </span>
            <span>Cập nhật lúc {data ? new Date(data.updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : '—'}</span>
          </div>
        </div>
      ) : (
        <EmptyState title="Chưa có dữ liệu trong khoảng thời gian này" description="Doanh thu và đơn hàng sẽ xuất hiện tại đây khi có giao dịch." />
      )}
    </section>
  );
}
