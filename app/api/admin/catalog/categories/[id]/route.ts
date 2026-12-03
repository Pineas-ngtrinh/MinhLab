// API cập nhật hoặc bật/tắt một danh mục sản phẩm theo ID.
import { NextRequest, NextResponse } from 'next/server';
import { authorizeRoles } from '../../../../../../src/lib/auth-session';
import { apiErrorResponse } from '../../../../../../src/lib/api-response';
import { CatalogManagement } from '../../../../../../src/server/catalog';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await authorizeRoles(request, ['ADMIN']);
    if (access.response) return access.response;
    const category = await CatalogManagement.deleteCategory((await params).id, access.session!.id);
    return NextResponse.json(
      { success: true, data: category },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return apiErrorResponse(error, 'Không thể xóa danh mục.');
  }
}
