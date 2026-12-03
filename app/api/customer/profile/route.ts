// API hồ sơ khách hàng: cập nhật họ tên, số điện thoại và địa chỉ giao mặc định.
import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '../../../../src/lib/api-response';
import { authorizeRoles } from '../../../../src/lib/auth-session';
import { AppError } from '../../../../src/lib/errors';
import { isRecord, parseCustomerAddressInput, readJson, textField } from '../../../../src/lib/request-validation';
import { AuthService } from '../../../../src/server/auth';

export async function PATCH(request: NextRequest) {
  try {
    const access = await authorizeRoles(request, ['CUSTOMER']);
    if (access.response) return access.response;
    const body = await readJson(request);
    if (!isRecord(body)) throw new AppError('Thông tin cá nhân không hợp lệ.');
    const data = await AuthService.updateCustomerProfile(access.session!.id, {
      fullName: textField(body.fullName, 'Họ tên', 120),
      phone: textField(body.phone, 'Số điện thoại', 20),
      deliveryAddress: parseCustomerAddressInput(body.deliveryAddress),
    });
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiErrorResponse(error, 'Không thể lưu thông tin cá nhân.');
  }
}
