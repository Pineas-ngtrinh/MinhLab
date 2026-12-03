// API xác nhận đặt lại mật khẩu: đổi mật khẩu mới và thu hồi toàn bộ phiên cũ.
import { AppError } from '../../../../../src/lib/errors';
import { apiErrorResponse } from '../../../../../src/lib/api-response';
import { NextRequest, NextResponse } from 'next/server';
import { readJson, isRecord, textField } from '../../../../../src/lib/request-validation';
import { AuthService } from '../../../../../src/server/auth';

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request);
    if (!isRecord(body)) throw new AppError('Yêu cầu không hợp lệ.');
    if (typeof body.password !== 'string') throw new AppError('Mật khẩu không hợp lệ.');
    if (body.code !== undefined || body.email !== undefined) {
      await AuthService.resetPassword(textField(body.code, 'Mã đặt lại mật khẩu', 8), body.password, textField(body.email, 'Email', 255));
    } else {
      await AuthService.resetPassword(textField(body.token, 'Token', 128), body.password);
    }
    return NextResponse.json({ success: true, message: 'Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại.' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: unknown) {
    return apiErrorResponse(error, 'Không thể xử lý yêu cầu tài khoản.');
  }
}
