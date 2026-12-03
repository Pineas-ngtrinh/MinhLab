// API /api/visitor-presence: ghi nhận lượt đang xem trang để hiển thị số người đang ghé xưởng.
import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '../../../src/lib/api-response';
import { recordVisitor } from '../../../src/server/visitor-presence';

const COOKIE_NAME = 'minhlab_viewer';
const VIEWER_ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export async function POST(request: NextRequest) {
  const cookie = request.cookies.get(COOKIE_NAME)?.value;
  const visitorId = cookie && VIEWER_ID_PATTERN.test(cookie) ? cookie : randomUUID();

  try {
    const count = await recordVisitor(visitorId);
    const response = NextResponse.json({ success: true, data: { count } }, {
      headers: { 'Cache-Control': 'no-store' },
    });
    response.cookies.set(COOKIE_NAME, visitorId, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict',
      path: '/api/visitor-presence', maxAge: 300,
    });
    return response;
  } catch (error) {
    return apiErrorResponse(error, 'Chưa thể cập nhật lượt xem trực tuyến.');
  }
}
