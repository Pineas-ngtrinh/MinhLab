// Thanh tiến độ xử lý đơn hàng 7 bước rõ ràng cho khách tại /tai-khoan và /theo-doi-don.
// Luôn suy diễn từ dữ liệu đơn, thanh toán và tiến độ từng món hiện có (không bịa trạng thái nghiệp vụ mới).

import { Check } from 'lucide-react';
import type { CustomerOrderData, PaymentSummaryData, ProductionProgressData } from '../../contracts/orders';

const ORDER_STEPS = [
  'Chờ thanh toán',
  'Đã xác nhận',
  'Chuẩn bị / in',
  'Kiểm tra / đóng gói',
  'Sẵn sàng giao',
  'Đang giao',
  'Đã giao',
] as const;

const QC_OR_PACKING_STATUSES = new Set<ProductionProgressData['status']>([
  'WAITING_QC',
  'FINISHING_REVIEW',
  'WAITING_PACKING',
  'PACKING',
  'READY_FOR_DISPATCH',
]);

const PACKING_ONLY_STATUSES = new Set<ProductionProgressData['status']>([
  'WAITING_PACKING',
  'PACKING',
  'READY_FOR_DISPATCH',
]);

export interface CustomerOrderProgressInput {
  orderStatus: CustomerOrderData['orderStatus'];
  paymentStatus: CustomerOrderData['paymentStatus'];
  production?: CustomerOrderData['production'];
  payment?: Pick<PaymentSummaryData, 'verificationStatus' | 'transferredAt'> | null;
}

export function CustomerOrderProgress({ order }: { order: CustomerOrderProgressInput }) {
  if (order.orderStatus === 'CANCELLED') {
    return (
      <section aria-label="Trạng thái đơn hàng" className="rounded-xl border border-[#EB4037]/30 bg-[#EB4037]/10 px-4 py-3">
        <p role="status" className="text-sm font-medium text-[#FFB0A7]">
          Đơn đã hủy. Bạn có thể xem lại thông tin đã lưu và liên hệ MinhLab nếu cần hỗ trợ.
        </p>
      </section>
    );
  }

  let current = ({
    PENDING_PAYMENT: 0,
    DEPOSIT_PAID: 0,
    CONFIRMED: 1,
    IN_PRODUCTION: 2,
    READY_TO_SHIP: 4,
    SHIPPED: 5,
    COMPLETED: 6,
  })[order.orderStatus];

  const items = order.production ?? [];
  const allInQcOrPacking = items.length > 0 && items.every((item) => QC_OR_PACKING_STATUSES.has(item.status));
  const someInQcOrPacking = items.length > 0 && items.some((item) => QC_OR_PACKING_STATUSES.has(item.status));
  const skippedPrinting = order.orderStatus === 'CONFIRMED'
    && items.length > 0
    && items.every((item) => PACKING_ONLY_STATUSES.has(item.status));
  const isMixedPending = ['CONFIRMED', 'IN_PRODUCTION'].includes(order.orderStatus)
    && items.length > 1
    && someInQcOrPacking
    && !allInQcOrPacking;

  if (['CONFIRMED', 'IN_PRODUCTION'].includes(order.orderStatus) && allInQcOrPacking) {
    current = 3;
  }

  const paymentDeclared = order.orderStatus === 'PENDING_PAYMENT'
    && order.paymentStatus === 'UNPAID'
    && order.payment?.verificationStatus === 'PENDING'
    && Boolean(order.payment.transferredAt);
  const paymentRejected = order.orderStatus === 'PENDING_PAYMENT'
    && order.paymentStatus === 'UNPAID'
    && order.payment?.verificationStatus === 'REJECTED';

  let description: string;
  if (current === 0) {
    if (order.orderStatus === 'DEPOSIT_PAID') {
      description = 'Shop đã ghi nhận tiền cọc; đơn đang chờ hoàn tất thanh toán theo thỏa thuận.';
    } else if (paymentRejected) {
      description = 'Khai báo chuyển khoản cần kiểm tra lại hoặc chuyển bổ sung. Xem ghi chú đối soát bên dưới để gửi lại.';
    } else if (paymentDeclared) {
      description = 'Bạn đã báo chuyển khoản. Đơn vẫn đang ở bước Chờ thanh toán cho đến khi chủ shop đối soát sao kê và xác nhận tiền về.';
    } else {
      description = 'Đơn đã được tạo. Sau khi chuyển khoản VietQR, hãy báo shop để chủ shop kiểm tra và xác nhận tiền về.';
    }
  } else if (current === 1) {
    description = isMixedPending
      ? 'Shop đã xác nhận đơn. Một số món có sẵn đang chờ đóng gói, các món còn lại đang chờ xếp lịch sản xuất trước khi giao chung.'
      : 'Shop đã xác nhận đơn và đang chuẩn bị hàng hoặc sắp lịch in.';
  } else if (current === 2) {
    description = isMixedPending
      ? 'Một số món đã sẵn sàng hoặc đang đóng gói, nhưng xưởng vẫn đang chế tác các món còn lại trước khi bàn giao đủ đơn.'
      : 'Xưởng đang chuẩn bị hoặc chế tác các sản phẩm trong đơn. Xem tiến độ từng món bên dưới.';
  } else if (current === 3) {
    description = skippedPrinting
      ? 'Sản phẩm có sẵn không cần chờ in và đã đi thẳng tới bước kiểm tra, đóng gói.'
      : 'Toàn bộ sản phẩm trong đơn đang được kiểm tra chất lượng (QC) và đóng gói.';
  } else if (current === 4) {
    description = 'Toàn bộ sản phẩm đã đóng gói xong và sẵn sàng để shop bàn giao vận chuyển.';
  } else if (current === 5) {
    description = 'Đơn đã được bàn giao cho đơn vị vận chuyển. Xem thông tin giao hàng bên dưới.';
  } else {
    description = 'Đơn đã giao xong. Bạn có thể gửi góp ý hoặc yêu cầu hỗ trợ theo chính sách cửa hàng.';
  }

  return (
    <section aria-label="Các bước xử lý đơn hàng" className="space-y-3 rounded-xl border border-[#27313C] bg-[#0F141A] p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-[#C8A261]">Hiện tại: {ORDER_STEPS[current]}</p>
        <span className="rounded-md border border-[#27313C] bg-[#0B0F14] px-2 py-0.5 font-mono text-[11px] text-[#A5ADB8]">
          Bước {current + 1}/{ORDER_STEPS.length}
        </span>
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ORDER_STEPS.map((label, index) => {
          const isCurrent = index === current;
          const isDone = index < current;
          const isSkippedPrinting = skippedPrinting && index === 2;
          return (
            <li
              key={label}
              aria-current={isCurrent ? 'step' : undefined}
              className={
                'flex items-center gap-1.5 rounded-lg border px-2.5 py-2 font-sans text-xs transition-colors '
                + (isCurrent
                  ? 'border-[#C8A261] bg-[#C8A261]/10 font-semibold text-[#F4F1EA]'
                  : isDone
                    ? 'border-[#27313C] bg-[#141A21] text-[#C9D8C8]'
                    : 'border-[#27313C]/70 bg-[#0B0F14] text-[#737D89]')
              }
            >
              {isDone ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#6F9576]" />
              ) : (
                <span aria-hidden="true" className="font-mono text-[11px]">{index + 1}.</span>
              )}
              <span className="min-w-0 break-words">
                {label}
                {isSkippedPrinting && <span className="sr-only"> (bỏ qua vì hàng có sẵn)</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="font-sans text-sm leading-6 text-[#A5ADB8]">{description}</p>
    </section>
  );
}
