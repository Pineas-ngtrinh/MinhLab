import { NextRequest, NextResponse } from 'next/server';
import { authorizeRoles } from '../../../src/lib/auth-session';
import { apiErrorResponse } from '../../../src/lib/api-response';
import { readJson } from '../../../src/lib/request-validation';
import { ShippingPromotions } from '../../../src/server/shipping-promotion';

export async function GET() {
  try {
    return NextResponse.json({ success: true, data: await ShippingPromotions.read() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiErrorResponse(error, 'Không tải được khuyến mãi vận chuyển.'); }
}
export async function PUT(request: NextRequest) {
  try {
    const access = await authorizeRoles(request, ['ADMIN']);
    if (access.response) return access.response;
    return NextResponse.json({ success: true, data: await ShippingPromotions.save(await readJson(request), access.session!.id) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiErrorResponse(error, 'Không lưu được khuyến mãi vận chuyển.'); }
}
