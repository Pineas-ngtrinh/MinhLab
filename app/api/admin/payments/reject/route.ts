// Ghi quyết định đối soát theo bản khai quản trị viên đang xem.
import { AppError } from '../../../../../src/lib/errors';
import { apiErrorResponse } from '../../../../../src/lib/api-response';
import { parsePaymentReview, readJson, isRecord, textField } from '../../../../../src/lib/request-validation';
import { NextResponse } from 'next/server';
import { NextRequest } from 'next/server';
import { OrderService } from '../../../../../src/server/orders';
import { authorizeRoles } from '../../../../../src/lib/auth-session';
import { PAYMENT_REJECTION_ORDER_ACTIONS, type PaymentRejectionOrderAction } from '../../../../../src/contracts/orders';

export async function POST(req: NextRequest) {
  try {
    const access = await authorizeRoles(req, ['ADMIN']);
    if (access.response || !access.session) return access.response ?? NextResponse.json({ success: false, error: 'Chưa xác thực.' }, { status: 401 });

    const body = await readJson(req);
    if (!isRecord(body)) throw new AppError('Yêu cầu không hợp lệ.');
    const orderNumber = textField(body.orderNumber, 'Mã đơn', 40);
    const reason = textField(body.reason, 'Lý do', 2000, false);
    const rawOrderAction = body.orderAction;
    let orderAction: PaymentRejectionOrderAction = 'KEEP_OPEN';
    if (rawOrderAction !== undefined && rawOrderAction !== null && rawOrderAction !== '') {
      if (typeof rawOrderAction !== 'string' || !PAYMENT_REJECTION_ORDER_ACTIONS.includes(rawOrderAction as PaymentRejectionOrderAction)) {
        throw new AppError('Thao tác xử lý đơn sau từ chối không hợp lệ.');
      }
      orderAction = rawOrderAction as PaymentRejectionOrderAction;
    }

    if (!orderNumber) {
      return NextResponse.json(
        { success: false, error: 'Thiếu mã đơn hàng cần từ chối thanh toán.' },
        { status: 400 }
      );
    }

    const result = await OrderService.rejectPayment(
      orderNumber,
      access.session.id,
      reason || 'Giao dịch không hợp lệ hoặc chưa nhận được tiền',
      parsePaymentReview(body.review),
      { orderAction },
    );

    const message = orderAction === 'ARCHIVE_ORDER'
      ? `Đã từ chối thanh toán, hủy và xóa đơn ${orderNumber} khỏi danh sách quản trị.`
      : orderAction === 'CANCEL_ORDER'
        ? `Đã từ chối thanh toán và hủy đơn hàng ${orderNumber}.`
        : `Đã từ chối thanh toán cho đơn hàng ${orderNumber}.`;

    return NextResponse.json({
      success: true,
      data: result,
      message,
    });
  } catch (err: unknown) {
    return apiErrorResponse(err, 'Lỗi từ chối thanh toán');
  }
}
