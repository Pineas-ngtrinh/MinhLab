import type { ShippingPromotion } from '../../contracts/shipping-promotion';
import { AppError } from '../../lib/errors';

export function validateShippingPromotion(value: unknown): ShippingPromotion {
  if (!value || typeof value !== 'object') throw new AppError('Thông tin khuyến mãi không hợp lệ.');
  const input = value as Record<string, unknown>;
  const parseDate = (raw: unknown): string | null => {
    if (raw === undefined || raw === null || raw === '') return null;
    if (typeof raw !== 'string' || raw.startsWith('0000') || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      throw new AppError('Ngày cần có định dạng năm-tháng-ngày.');
    }
    const parsed = new Date(raw + 'T00:00:00Z');
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) {
      throw new AppError('Ngày không hợp lệ.');
    }
    return raw;
  };
  if (typeof input.enabled !== 'boolean' || !Number.isSafeInteger(input.revision) || Number(input.revision) < 1) {
    throw new AppError('Thông tin khuyến mãi không hợp lệ.');
  }
  const startsOn = parseDate(input.startsOn);
  const endsOn = parseDate(input.endsOn);
  if (input.enabled && (!startsOn || !endsOn)) {
    throw new AppError('Chọn ngày bắt đầu và ngày kết thúc.');
  }
  if (startsOn && endsOn && endsOn < startsOn) {
    throw new AppError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  }
  return { enabled: input.enabled, startsOn, endsOn, revision: Number(input.revision) };
}
