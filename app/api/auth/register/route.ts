// API đăng ký: tạo tài khoản CUSTOMER mới, lưu địa chỉ mặc định và gửi mã xác minh nếu bật.
import { apiErrorResponse } from '../../../../src/lib/api-response';
import { isRecord, parseDeliveryAddressInput, readJson, textField } from '../../../../src/lib/request-validation';
import { NextRequest, NextResponse } from 'next/server';
import { AuthService } from '../../../../src/server/auth';
import { createAuthSessionToken, setAuthSessionCookie } from '../../../../src/lib/auth-session';
import { deliverAccountMail } from '../../../../src/server/mail';

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await readJson(request);
    if (!isRecord(body) || typeof body.password !== 'string') {
      return NextResponse.json({ success: false, error: 'Thông tin đăng ký không hợp lệ.' }, { status: 400 });
    }

    const user = await AuthService.register({
      email: textField(body.email, 'Email', 255),
      fullName: textField(body.fullName, 'Họ tên', 120),
      phone: textField(body.phone, 'Số điện thoại', 20),
      password: body.password,
      deliveryAddress: parseDeliveryAddressInput(body.deliveryAddress),
    });

    const response = NextResponse.json({
      success: true,
      message: 'Tạo tài khoản MinhLab thành công.',
      data: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        role: user.role,
      },
    }, { status: 201, headers: { 'Cache-Control': 'no-store' } });

    if (user.status === 'PENDING') {
      await deliverAccountMail(user.notificationId);
      return NextResponse.json({ success: true, requiresEmailVerification: true, data: { id: user.id, email: user.email, fullName: user.fullName, role: user.role } }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
    }
    return setAuthSessionCookie(response, await createAuthSessionToken(user));
  } catch (err: unknown) {
    return apiErrorResponse(err, 'Lỗi khi đăng ký tài khoản');
  }
}
