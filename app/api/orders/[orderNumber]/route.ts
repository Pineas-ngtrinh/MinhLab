// API tra cứu chi tiết một đơn hàng (GET) và hủy đơn chưa thanh toán (PATCH).
import type { ApiResponse } from '../../../../src/contracts/api';
import type { TrackedOrderData } from '../../../../src/contracts/orders';
import { apiErrorResponse } from '../../../../src/lib/api-response';
import { NextRequest, NextResponse } from 'next/server';
import { OrderService } from '../../../../src/server/orders';
import { readAuthSession } from '../../../../src/lib/auth-session';
import { AppError } from '../../../../src/lib/errors';
import { isRecord, readJson, textField } from '../../../../src/lib/request-validation';

// Xem thông tin đơn theo mã đơn: chỉ trả dữ liệu cho đúng chủ tài khoản hoặc tracking token hợp lệ (tương thích đơn lịch sử).
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ orderNumber: string }> }
) {
  try {
    const { orderNumber } = await params;
    const session = await readAuthSession(request);
    const trackingToken = request.nextUrl.searchParams.get('token') ?? undefined;
    const ownerId = session?.role === 'CUSTOMER' ? session.id : undefined;
    const result = await OrderService.getOrderByNumber(orderNumber, trackingToken, ownerId);

    if (!result) {
      return NextResponse.json({
        success: false,
        error: 'Không tìm thấy đơn hàng hoặc liên kết tra cứu đã hết hạn.',
      }, { status: 404 });
    }

    return NextResponse.json<ApiResponse<TrackedOrderData>>({
      success: true,
      data: {
        production:result.production,
        shipment: result.shipment,
        feedback: result.feedback,
        orderNumber: result.order.order_number,
        orderStatus: result.order.order_status,
        paymentStatus: result.order.payment_status,
        paymentTiming: result.order.payment_timing,
        grandTotal: result.order.grand_total,
        shippingAddress: result.order.shipping_address_line,
        customerName: result.order.customer_name_snapshot,
        customerEmail: result.order.customer_email_snapshot,
        customerPhone: result.order.customer_phone_snapshot,
        customerNote: result.order.customer_note,
        shippingRecipientName: result.order.shipping_recipient_name,
        shippingRecipientPhone: result.order.shipping_recipient_phone,
        shippingWardName: result.order.shipping_ward_name ?? undefined,
        shippingProvinceName: result.order.shipping_province_name,
        payment: result.payment ? {
          receivingBank:result.payment.receivingBank,
          paymentNumber: result.payment.payment_number,
          paymentMethod: result.payment.payment_method,
          amount: result.payment.amount,
          verificationStatus: result.payment.verification_status,
          transferredAt: result.payment.transferred_at,
          verifiedAt: result.payment.verified_at,
          rejectionReason: result.payment.rejection_reason,
        } : null,
        returnRequest: result.returnRequest ? {
          status: result.returnRequest.status,
          reason: result.returnRequest.reason,
          requestedAt: result.returnRequest.requestedAt,
          receivedAt: result.returnRequest.receivedAt,
          refundedAt: result.returnRequest.refundedAt,
          refundedAmount: result.returnRequest.refundedAmount,
          transactionReference: result.returnRequest.transactionReference,
        } : undefined,
        items: result.items.map((i) => ({
          itemName: i.item_name_snapshot,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          lineTotal: i.line_total,
        })),
      },
    });
  } catch (error: unknown) {
    return apiErrorResponse(error, 'Không thể xử lý yêu cầu. Vui lòng thử lại sau.');
  }
}

// Hủy đơn chưa thanh toán: khách phải xác nhận chưa chuyển khoản để trả lại tồn kho IN_STOCK nếu có.
export async function PATCH(request: NextRequest, context: { params: Promise<{ orderNumber: string }> }) {
  try {
    const body: unknown = await readJson(request);
    if (!isRecord(body) || body.action !== 'CANCEL_UNPAID' || body.notTransferred !== true) {
      throw new AppError('Vui lòng xác nhận bạn chưa chuyển khoản để hủy đơn.');
    }
    const orderNumber = textField((await context.params).orderNumber, 'Mã đơn', 40);
    const session = await readAuthSession(request);
    const token = request.headers.get('X-Order-Tracking-Token');
    const order = await OrderService.cancelUnpaidOrder(orderNumber,
      token ? textField(token, 'Token tra cứu', 128) : undefined,
      session?.role === 'CUSTOMER' ? session.id : undefined);
    return NextResponse.json({ success: true, data: { orderStatus: order.order_status } },
      { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: unknown) {
    return apiErrorResponse(error, 'Không thể hủy đơn hàng.');
  }
}
