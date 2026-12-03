// Hằng số nhãn trạng thái, định dạng thời gian và diễn giải trạng thái tệp 3D cho yêu cầu in.

import type { PrintRequestView } from '../../contracts/print-requests';

export const PRINT_REQUEST_STATUS_LABELS: Record<string, string> = {
  SUBMITTED: 'Chờ kiểm tra',
  UNDER_REVIEW: 'Đang kiểm tra',
  NEEDS_REVISION: 'Cần bổ sung',
  READY_FOR_QUOTE: 'Đã báo giá',
  CLOSED: 'Đã đóng',
  REJECTED: 'Không nhận in',
};

export function formatPrintRequestDate(value: string): string {
  return new Date(value).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Tạo chuỗi datetime-local cộng thêm số ngày để điền sẵn hạn báo giá.
export function futureLocalInput(daysAhead: number): string {
  const target = new Date(Date.now() + (daysAhead * 24 * 60 + 7 * 60) * 60_000);
  return target.toISOString().slice(0, 16);
}

/** Diễn giải ngắn trạng thái tệp để khách và xưởng nhìn là hiểu ngay. */
export function describePrintFileStatus(
  file: NonNullable<PrintRequestView['file']>,
): { label: string; nextAction: string; tone: 'ok' | 'warn' | 'error' } {
  if (file.availability === 'PURGED') {
    return { label: 'Tệp đã hết hạn lưu trữ', nextAction: 'Gửi lại tệp mới nếu muốn đặt in.', tone: 'warn' };
  }
  if (file.scanStatus === 'PENDING') {
    return { label: 'Đang kiểm tra an toàn tệp…', nextAction: 'Chờ hệ thống quét xong rồi bấm Tải lại.', tone: 'warn' };
  }
  if (file.scanStatus === 'INFECTED') {
    return { label: 'Tệp không đạt kiểm tra an toàn', nextAction: 'Vui lòng gửi bản tệp sạch khác.', tone: 'error' };
  }
  if (file.scanStatus !== 'CLEAN') {
    return { label: 'Lỗi đọc tệp', nextAction: 'Hãy tải lại tệp hoặc liên hệ xưởng.', tone: 'error' };
  }
  if (file.analysisStatus === 'FAILED') {
    return { label: 'Tệp sạch · cần xưởng kiểm thủ công', nextAction: 'Xưởng sẽ tải file để đo và báo giá.', tone: 'warn' };
  }
  if (file.analysisStatus === 'MANUAL_REVIEW') {
    return { label: 'Tệp OBJ/STEP · chờ đo kích thước', nextAction: 'Tải file mở trên phần mềm 3D rồi nhập kích thước.', tone: 'warn' };
  }
  return { label: 'Tệp đạt chuẩn · sẵn sàng xem 3D & báo giá', nextAction: '', tone: 'ok' };
}
