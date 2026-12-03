// API tải tệp mô hình 3D riêng tư theo 3 vai trò hợp lệ (CUSTOMER, WORKSHOP_OPERATOR, ADMIN).
import { NextRequest, NextResponse } from 'next/server';
import { authorizeRoles } from '../../../../src/lib/auth-session';
import { apiErrorResponse } from '../../../../src/lib/api-response';
import { downloadPrivateFile } from '../../../../src/server/private-files';
import { uuidField } from '../../../../src/lib/catalog-validation';

// Kiểm tra vai trò ở route rồi đối chiếu điều kiện sở hữu/phân công/mẻ custom và trạng thái quét CLEAN ở server.
export async function GET(request: NextRequest, context: {
    params: Promise<{
        id: string;
    }>;
}) {
    try {
        const a = await authorizeRoles(request, ['CUSTOMER', 'WORKSHOP_OPERATOR', 'ADMIN']);
        if (a.response)
            return a.response;
        const file = await downloadPrivateFile(uuidField((await context.params).id), a.session!.id, a.session!.role);
        return new NextResponse(file.body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': file.bytes, 'Content-Disposition': `attachment; filename="${file.filename}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox" } });
    }
    catch (error) {
        return apiErrorResponse(error, 'Không thể đọc file riêng tư.');
    }
}
