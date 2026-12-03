import type { ProductionBatchPolicy } from '../contracts/production';
import { parsePlanningSince } from '../domain/production/order-scope';
import { AppError } from '../lib/errors';
export function productionPlanningSince(): string {
    try { return parsePlanningSince(process.env.MINHLAB_PRODUCTION_ORDERS_SINCE ?? '2026-11-20T00:00:00+07:00'); }
    catch { throw new AppError('Chưa xác nhận ngày bắt đầu áp dụng điều phối. Cần cấu hình MINHLAB_PRODUCTION_ORDERS_SINCE trước khi lập hoặc duyệt kế hoạch mới.', 503); }
}
/** Đọc ngưỡng gom mẻ đang áp dụng để hiển thị minh bạch trên màn hình điều phối. */
export function productionBatchPolicy(env: NodeJS.ProcessEnv = process.env): ProductionBatchPolicy {
    const rawMin = Number(env.MINHLAB_BATCH_MIN_ORDERS ?? 3);
    const rawHours = Number(env.MINHLAB_BATCH_MAX_WAIT_HOURS ?? 24);
    return {
        minOrders: Number.isSafeInteger(rawMin) && rawMin >= 1 && rawMin <= 100 ? rawMin : 3,
        maxWaitHours: Number.isFinite(rawHours) && rawHours > 0 ? rawHours : 24,
        workerEnabled: env.MINHLAB_PRODUCTION_WORKER_ENABLED === 'true',
    };
}
