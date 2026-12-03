// Quy tắc lọc các đơn hàng nằm trong mốc thời gian lập kế hoạch sản xuất.
import type { ProductionItem, ProductionSnapshot } from '../../contracts/production';
import { eligible, unmet } from './planning';

/** An explicit, fixed instant; never a moving lookback that silently drops waiting orders. */
export function parsePlanningSince(value: string | undefined): string {
    if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(`${value.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) !== value.slice(0, 10))
        throw new Error('Cần cấu hình MINHLAB_PRODUCTION_ORDERS_SINCE bằng ngày giờ ISO có múi giờ đã được xác nhận.');
    return new Date(value).toISOString();
}
export function inPlanningScope(item: Pick<ProductionItem, 'placedAt'>, since: string, until?: string): boolean {
    const placed = Date.parse(item.placedAt);
    if (!Number.isFinite(placed) || placed < Date.parse(since)) return false;
    if (until !== undefined) {
        const upper = Date.parse(until);
        if (!Number.isFinite(upper) || placed > upper) return false;
    }
    return true;
}
export function planningCandidates(snapshot: ProductionSnapshot, since: string, until?: string): ProductionItem[] {
    return snapshot.items.filter(item => {
        if (!inPlanningScope(item, since, until) || !eligible(item) || item.stockReserved || item.packedAt || item.dispatchReadyAt) return false;
        const needs = unmet(snapshot, item);
        // Unknown BOM must reach WAITING_DATA rather than vanish from the queue.
        return needs === null || needs.some(need => need.quantity > 0);
    }).sort((a, b) => Date.parse(a.placedAt) - Date.parse(b.placedAt) || a.orderId.localeCompare(b.orderId) || a.id.localeCompare(b.id));
}

/** Chia danh sách đơn thành từng đợt gom theo khung ngày (mặc định 2 ngày, giữ đúng thứ tự FIFO). */
export function splitOrderWaves(items: ProductionItem[], windowDays = 2): { startAt: string; endAt: string; items: ProductionItem[] }[] {
    const sorted = [...items].sort((a, b) => Date.parse(a.placedAt) - Date.parse(b.placedAt) || a.orderId.localeCompare(b.orderId) || a.id.localeCompare(b.id));
    const windowMs = Math.max(1, windowDays) * 24 * 60 * 60 * 1000;
    const waves: { startMs: number; endMs: number; items: ProductionItem[] }[] = [];
    // Gom theo đơn để không cắt đôi các dòng thuộc cùng một đơn hàng.
    const byOrder = new Map<string, ProductionItem[]>();
    for (const item of sorted) byOrder.set(item.orderId, [...(byOrder.get(item.orderId) ?? []), item]);
    for (const orderItems of byOrder.values()) {
        const placedMs = Date.parse(orderItems[0].placedAt);
        const current = waves.at(-1);
        if (!current || !Number.isFinite(placedMs) || placedMs - current.startMs >= windowMs) {
            waves.push({ startMs: placedMs, endMs: placedMs, items: [...orderItems] });
        } else {
            current.endMs = Math.max(current.endMs, placedMs);
            current.items.push(...orderItems);
        }
    }
    return waves.map(w => ({
        startAt: new Date(w.startMs).toISOString(),
        endAt: new Date(w.endMs).toISOString(),
        items: w.items,
    }));
}

/** Keep an entire order together and never mix independent held groups in one proposal. */
export function planningScopes(snapshot: ProductionSnapshot, since: string, limit = 100, until?: string, windowDays?: number): ProductionItem[][] {
    const orders = new Map<string, ProductionItem[]>();
    for (const item of planningCandidates(snapshot, since, until)) orders.set(item.orderId, [...(orders.get(item.orderId) ?? []), item]);
    const scopes = new Map<string, ProductionItem[][]>();
    for (const items of orders.values()) {
        if (items.length > limit) throw new Error('Một đơn vượt giới hạn dòng cho một phương án; cần xử lý riêng.');
        const groups = [...new Set(items.map(item => item.groupId).filter(Boolean))].sort();
        const missing = items.some(item => !snapshot.revisions.some(r => r.id === item.bomRevisionId && r.kind === 'BOM' && r.status === 'PUBLISHED'));
        const key = `${missing ? 'waiting' : 'ready'}:${groups.join(',') || 'unassigned'}`;
        const chunks = scopes.get(key) ?? [[]];
        if (chunks[chunks.length - 1].length + items.length > limit) chunks.push([]);
        chunks[chunks.length - 1].push(...items);
        scopes.set(key, chunks);
    }
    const ordered = [...scopes.entries()].sort(([a], [b]) => Number(a.startsWith('waiting')) - Number(b.startsWith('waiting'))).flatMap(([, chunks]) => chunks).filter(scope => scope.length);
    if (!windowDays || windowDays <= 0) return ordered;
    return ordered.flatMap(scope => splitOrderWaves(scope, windowDays).map(wave => wave.items));
}
