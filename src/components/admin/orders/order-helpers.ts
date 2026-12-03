// Hằng số nhãn trạng thái và hàm thuần định dạng / giải thích điều kiện xử lý đơn hàng quản trị.
import type { OrderItemAdmin } from '../admin.types';

export const ORDER_STATUS_FILTERS = [
  ['ALL', 'Tất cả đơn hàng'],
  ['PENDING_PAYMENT', 'Chờ thanh toán'],
  ['DEPOSIT_PAID', 'Đã nhận tiền cọc'],
  ['CONFIRMED', 'Đã xác nhận'],
  ['IN_PRODUCTION', 'Đang sản xuất'],
  ['READY_TO_SHIP', 'Sẵn sàng giao'],
  ['SHIPPED', 'Đang giao'],
  ['COMPLETED', 'Hoàn tất'],
  ['CANCELLED', 'Đã hủy'],
] as const;

export const ORDER_QUICK_FILTERS = [
  'ALL',
  'PENDING_PAYMENT',
  'CONFIRMED',
  'IN_PRODUCTION',
  'READY_TO_SHIP',
] as const;

export const ORDER_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  ORDER_STATUS_FILTERS.filter(([status]) => status !== 'ALL'),
);

export const RETURN_STATUS_LABELS = {
  REQUESTED: 'Chờ nhận hàng',
  RETURN_RECEIVED: 'Chờ ghi hoàn',
  REFUNDED: 'Đã ghi hoàn',
} as const;

const adminDateTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/** Định dạng thời điểm khai báo/bàn giao theo giờ Việt Nam. */
export function formatAdminTime(value?: string): string {
  if (!value) return 'Chưa khai báo';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Chưa rõ thời gian' : adminDateTime.format(date);
}

/** Giải thích lý do đơn hàng chưa thể hủy nhanh. */
export function orderCancellationReason(order: OrderItemAdmin): string | null {
  if (order.payment?.verificationStatus === 'PENDING' && order.payment.transferredAt) {
    return 'Khách đã báo chuyển khoản. Bấm Kiểm tra thanh toán để đối chiếu hoặc từ chối & hủy đơn.';
  }
  if (order.activeWorkshopJob) return 'Đơn còn công việc đang mở ở xưởng.';
  return null;
}

/** Giải thích lý do đơn hàng chưa thể ẩn khỏi danh sách quản trị. */
export function orderDeletionReason(order: OrderItemAdmin): string | null {
  if (order.paymentStatus !== 'UNPAID') return 'Đơn đã có thanh toán; cần giữ lịch sử.';
  if (order.payment?.verificationStatus === 'PENDING' && order.payment.transferredAt) {
    return 'Khách đã báo chuyển khoản. Bấm Kiểm tra thanh toán để đối chiếu hoặc từ chối & xóa đơn.';
  }
  if (order.orderStatus === 'SHIPPED' || order.orderStatus === 'COMPLETED') {
    return 'Đơn đã bàn giao hoặc hoàn tất; cần giữ lịch sử.';
  }
  if (order.activeWorkshopJob) return 'Đơn còn công việc đang mở ở xưởng.';
  return null;
}

/** Chọn tông màu nhãn cho trạng thái đơn hàng. */
export function orderStatusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'accent' {
  if (status === 'COMPLETED') return 'success';
  if (status === 'CANCELLED') return 'danger';
  if (status === 'PENDING_PAYMENT') return 'warning';
  if (status === 'IN_PRODUCTION') return 'accent';
  return 'neutral';
}

/** Gợi ý bước nghiệp vụ tiếp theo cho nhân sự quản trị. */
export function orderNextStep(order: OrderItemAdmin): string {
  if (order.returnRequest?.status === 'REQUESTED') return 'Mở chi tiết để xử lý yêu cầu hoàn hàng.';
  if (order.returnRequest?.status === 'RETURN_RECEIVED') return 'Đã nhận lại hàng; mở chi tiết để ghi nhận hoàn tiền.';
  if (order.orderStatus === 'PENDING_PAYMENT') {
    return order.payment?.transferredAt
      ? 'Khách đã báo chuyển khoản. Đối chiếu giao dịch ngân hàng.'
      : 'Chờ khách thanh toán; kiểm tra khi có khai báo chuyển khoản.';
  }
  if (order.workshopManaged && order.orderStatus === 'CONFIRMED') return 'Mở bàn sản xuất để xem và duyệt kế hoạch in.';
  if (order.orderStatus === 'CONFIRMED') return 'Đơn đã xác nhận. Chuẩn bị thực hiện đơn.';
  if (order.orderStatus === 'IN_PRODUCTION') return 'Theo dõi mẻ in, kiểm tra chất lượng và đóng gói.';
  if (order.orderStatus === 'READY_TO_SHIP') return 'Bàn giao kiện hàng và ghi mã vận đơn.';
  if (order.orderStatus === 'SHIPPED') return 'Theo dõi giao hàng; xác nhận khi khách đã nhận.';
  if (order.orderStatus === 'COMPLETED') return 'Đơn đã hoàn tất. Mở chi tiết để xem lịch sử.';
  if (order.orderStatus === 'CANCELLED') return 'Đơn đã hủy. Lịch sử vẫn được lưu.';
  return 'Mở chi tiết để kiểm tra trạng thái và thanh toán.';
}
