// Kiểu dữ liệu DTO cho chỉ số doanh thu ròng và biểu đồ tổng quan quản trị.
export const ADMIN_OVERVIEW_PERIODS = ['7d', '30d', '12m'] as const;
export type AdminOverviewPeriod = (typeof ADMIN_OVERVIEW_PERIODS)[number];

export interface AdminOverview {
  period: AdminOverviewPeriod;
  updatedAt: string;
  metrics: {
    ordersInPeriod: number;
    confirmedPaymentsVnd: number;
    refundedVnd: number;
    netRevenueVnd: number;
    pendingPaymentReviews: number;
    activeProductionOrders: number;
  };
  trend: Array<{ key: string; label: string; orderCount: number; revenueVnd: number }>;
  statuses: Array<{ status: string; count: number }>;
}
