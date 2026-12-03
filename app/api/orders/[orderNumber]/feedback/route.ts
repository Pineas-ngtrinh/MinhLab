// API gửi hoặc sửa góp ý đánh giá cho đơn hàng đã hoàn tất.
import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '../../../../../src/lib/api-response';
import { readAuthSession } from '../../../../../src/lib/auth-session';
import { AppError } from '../../../../../src/lib/errors';
import { isRecord, readJson, textField } from '../../../../../src/lib/request-validation';
import { OrderService } from '../../../../../src/server/orders';

export async function PUT(request: NextRequest, { params }: { params: Promise<{ orderNumber: string }> }) {
  try {
    const orderNumber = textField((await params).orderNumber, 'Mã đơn', 40);
    const body = await readJson(request);
    if (!isRecord(body) || typeof body.rating !== 'number' || !Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) {
      throw new AppError('Vui lòng chọn từ 1 đến 5 sao.');
    }
    const comment = textField(body.comment, 'Góp ý', 1000, false);
    const rawToken = request.headers.get('X-Order-Tracking-Token');
    const token = rawToken ? textField(rawToken, 'Token tra cứu', 128) : undefined;
    const session = await readAuthSession(request);
    const data = await OrderService.sendFeedback(orderNumber, session?.role === 'CUSTOMER' ? session.id : null, token, body.rating, comment);
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiErrorResponse(error, 'Chưa thể gửi góp ý. Vui lòng thử lại.');
  }
}
