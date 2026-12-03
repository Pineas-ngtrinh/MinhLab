// API quản lý phiếu yêu cầu in 3D và báo giá chính thức (CUSTOMER, WORKSHOP_OPERATOR và ADMIN).
import { NextRequest, NextResponse } from 'next/server';
import { authorizeRoles } from '../../../src/lib/auth-session';
import { apiErrorResponse } from '../../../src/lib/api-response';
import { parsePageOptions } from '../../../src/lib/pagination';
import { readJson } from '../../../src/lib/request-validation';
import { printWorkspace, executePrintRequest } from '../../../src/server/print-requests';
import type { RequestActor } from '../../../src/services/print-requests/print-request.ports';

// Tải danh sách phiếu in theo phạm vi vai trò.
export async function GET(request: NextRequest) {
    try {
        const a = await authorizeRoles(request, ['CUSTOMER', 'WORKSHOP_OPERATOR', 'ADMIN']);
        if (a.response)
            return a.response;
        return NextResponse.json({ success: true, data: await printWorkspace({ id: a.session!.id, role: a.session!.role as RequestActor['role'] }, parsePageOptions(request.nextUrl.searchParams, ['SUBMITTED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'READY_FOR_QUOTE', 'CLOSED', 'REJECTED']), request.nextUrl.searchParams.get('mine') === '1') }, { headers: { 'Cache-Control': 'no-store' } });
    }
    catch (error) {
        return apiErrorResponse(error, 'Không thể tải yêu cầu in.');
    }
}
// Trường action cho biết người dùng đang gửi phiếu, thẩm định hay xử lý báo giá.
export async function POST(request: NextRequest) {
    try {
        const a = await authorizeRoles(request, ['CUSTOMER', 'WORKSHOP_OPERATOR', 'ADMIN']);
        if (a.response)
            return a.response;
        return NextResponse.json({ success: true, data: await executePrintRequest(await readJson(request), { id: a.session!.id, role: a.session!.role as RequestActor['role'] }, request.headers.get('Idempotency-Key')) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    catch (error) {
        return apiErrorResponse(error, 'Không thể lưu yêu cầu in.');
    }
}
