// API sổ địa chỉ 2 cấp của khách hàng đang đăng nhập (xem, thêm, đặt mặc định, xóa).
import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '../../../../src/lib/api-response';
import { authorizeRoles } from '../../../../src/lib/auth-session';
import { parseCustomerAddressInput, readJson } from '../../../../src/lib/request-validation';
import { CustomerAddressService } from '../../../../src/server/customer-addresses';

export async function GET(request: NextRequest) {
  try {
    const access = await authorizeRoles(request, ['CUSTOMER']);
    if (access.response) return access.response;
    const userId = access.session?.id;
    if (!userId) return NextResponse.json({ success: false, error: 'Phiên đăng nhập không hợp lệ.' }, { status: 401 });
    return NextResponse.json({ success: true, data: await CustomerAddressService.list(userId) }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error: unknown) {
    return apiErrorResponse(error, 'Không thể tải sổ địa chỉ.');
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await authorizeRoles(request, ['CUSTOMER']);
    if (access.response) return access.response;
    const userId = access.session?.id;
    if (!userId) return NextResponse.json({ success: false, error: 'Phiên đăng nhập không hợp lệ.' }, { status: 401 });
    const address = parseCustomerAddressInput(await readJson(request));
    return NextResponse.json({ success: true, data: await CustomerAddressService.create(userId, address) }, { status: 201 });
  } catch (error: unknown) {
    return apiErrorResponse(error, 'Không thể lưu địa chỉ.');
  }
}
