import test from 'node:test';
import assert from 'node:assert/strict';
import { readApiResponse } from '../read-api-response';

test('API reader preserves successful data and application error responses', async () => {
  const success = { success: true, data: { id: 'fixture-order' }, message: 'Đã lưu.' };
  const failure = { success: false, error: 'Đơn đã được cập nhật.' };

  assert.deepEqual(await readApiResponse(Response.json(success)), success);
  assert.deepEqual(await readApiResponse(Response.json(failure, { status: 409 })), failure);
});

test('API reader explains upload and rate limits even when the proxy returns HTML', async () => {
  await assert.rejects(readApiResponse(new Response('<html>Too large</html>', { status: 413 })), /Tệp vượt giới hạn/);
  await assert.rejects(readApiResponse(new Response('<html>Rate limited</html>', { status: 429 })), /yêu cầu quá nhanh/);
});

test('API reader hides HTML and JSON parser details for server and invalid responses', async () => {
  await assert.rejects(readApiResponse(new Response('<html>Gateway timeout</html>', { status: 502 })), {
    message: 'Máy chủ đang bận hoặc hết thời gian nhận tệp. Vui lòng thử lại sau.',
  });
  await assert.rejects(readApiResponse(new Response('<html>Login page</html>')), {
    message: 'Máy chủ chưa trả về kết quả hợp lệ. Vui lòng tải lại trang và thử lại.',
  });
});

test('API reader rejects payloads without a boolean success field', async () => {
  for (const value of [null, [], {}, { success: 'true', data: {} }]) {
    await assert.rejects(readApiResponse(Response.json(value)), /Phản hồi máy chủ chưa hợp lệ/);
  }
});
