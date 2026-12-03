// Từ đơn hàng và định mức linh kiện (BOM), tính phần thiếu rồi gom mẻ và xếp lịch in.
import { WorkshopCalendar } from './resource-schedule';
import { groupingDecision } from './grouping-rules';
import { fitPlate, type Piece } from './plate-layout';
import type { Revision, RevisionInput, ProductionSnapshot, ProductionItem, PlanBody, TechnicalCheckInput, PlannedJob } from '../../contracts/production';

export const componentStockKey = (id: string) => `component:${id}`;

export const finishedStockKey = (variant: string, bom: string) => `finished:${variant}:${bom}`;

export const materialStockKey = (spec: {
    material: string;
    color: string;
    appearance: string;
}) => `material:${spec.material}:${spec.color}:${spec.appearance}`;

// Chỉ lập kế hoạch cho đơn đủ điều kiện; COD ở đây dành cho đơn cũ.
export const eligible = (item: ProductionItem) => ['CONFIRMED', 'IN_PRODUCTION'].includes(item.orderStatus) && (item.paymentStatus === 'PAID' || item.paymentTiming === 'COD');

export const published = (s: ProductionSnapshot, id: string | null) => s.revisions.find(r => r.id === id && r.status === 'PUBLISHED');

export const compatibilityKey = (spec: {
    technology: string;
    material: string;
    color: string;
    appearance: string;
}) => JSON.stringify([spec.technology, spec.material, spec.color, spec.appearance]);

// Kiểm tra định mức, linh kiện và cấu hình máy trước khi dùng để lập kế hoạch.
export function revisionProblems(input: RevisionInput | Revision, snapshot: ProductionSnapshot): string[] {
    const problems: string[] = [];
    if (input.kind === 'BOM') {
        if (!input.body.lines.length)
            problems.push('BOM_EMPTY');
        const seen = new Set<string>();
        for (const line of input.body.lines) {
            if (!Number.isInteger(line.quantity) || line.quantity < 1)
                problems.push('INVALID_BOM_QUANTITY');
            const c = published(snapshot, line.componentRevisionId);
            if (!c || c.kind !== 'COMPONENT')
                problems.push(`COMPONENT_NOT_PUBLISHED:${line.componentRevisionId}`);
            if (seen.has(line.componentRevisionId))
                problems.push('DUPLICATE_BOM_COMPONENT');
            seen.add(line.componentRevisionId);
        }
    }
    else if (input.kind === 'COMPONENT') {
        if (!input.body.unit || input.body.objectsPerUnit === null || !Number.isInteger(input.body.objectsPerUnit) || input.body.objectsPerUnit < 1)
            problems.push('COMPONENT_UNIT_UNCONFIRMED');
        if (input.body.routing === 'PRINTED' && (!input.body.technology || !input.body.material || !input.body.color || !input.body.appearance))
            problems.push('PRINT_SPEC_INCOMPLETE');
    }
    else if (input.kind === 'PROFILE') {
        if (!input.body.technology || !input.body.material || !input.body.color || !input.body.appearance || !input.body.processCode)
            problems.push('PROFILE_INCOMPLETE');
        const printer = snapshot.printers.find(p => p.id === input.printerId);
        if (!printer || printer.technology !== input.body.technology)
            problems.push('PRINTER_TECHNOLOGY_MISMATCH');
    }
    return problems;
}

// Mẻ chỉ dùng được khi đúng quy cách, đủ thông số và xếp vừa bàn in.
export function checkProblems(check: TechnicalCheckInput, s: ProductionSnapshot): string[] {
    const profile = published(s, check.profileRevisionId);
    if (!profile || profile.kind !== 'PROFILE')
        return ['PROFILE_NOT_PUBLISHED'];
    const problems: string[] = [];
    if (!s.printers.some(p => p.id === profile.printerId && p.technology === profile.body.technology))
        problems.push('Công nghệ máy hiện tại không khớp hồ sơ in.');
    if (!Number.isInteger(check.durationMinutes) || check.durationMinutes < 1 || !Number.isInteger(check.preparationMinutes) || check.preparationMinutes < 0 || !Number.isInteger(check.finishingMinutes) || check.finishingMinutes < 0 || !Number.isFinite(check.materialQuantity) || check.materialQuantity <= 0)
        problems.push('INVALID_BATCH_ESTIMATE');
    if (check.plateReleaseMinutes !== undefined && (!Number.isInteger(check.plateReleaseMinutes) || check.plateReleaseMinutes < 0))
        problems.push('INVALID_BATCH_ESTIMATE');
    if (!check.resourcesConfirmed)
        problems.push('WORKSHOP_RESOURCES_UNCONFIRMED');
    const seen = new Set<string>();
    const pieces: Piece[] = [];
    for (const member of check.members) {
        if (!Number.isInteger(member.quantity) || member.quantity < 1)
            problems.push('INVALID_BATCH_QUANTITY');
        const c = published(s, member.componentRevisionId);
        if (!c || c.kind !== 'COMPONENT' || c.body.routing !== 'PRINTED')
            problems.push(`COMPONENT_NOT_PRINTABLE:${member.componentRevisionId}`);
        else if (compatibilityKey(c.body) !== compatibilityKey(profile.body))
            problems.push(`PROFILE_INCOMPATIBLE:${member.componentRevisionId}`);
        if (profile.body.plate && c?.kind === 'COMPONENT') {
            if (!c.body.envelope) problems.push('Chưa có kích thước cả đơn vị linh kiện để kiểm tra bàn in.');
            else pieces.push({ id: c.id, size: c.body.envelope, count: member.quantity });
        }
        if (seen.has(member.componentRevisionId))
            problems.push('DUPLICATE_CHECK_COMPONENT');
        seen.add(member.componentRevisionId);
    }
    if (profile.body.groupingRules?.length) {
        const parts = check.members.flatMap(m => {
            const c = published(s, m.componentRevisionId);
            return c?.kind === 'COMPONENT' ? [c.body] : [];
        });
        const decision = groupingDecision(profile.body.groupingRules, parts);
        if (!decision.permitted) problems.push(`Quy tắc chặn mẻ: ${decision.ids.join(', ')}${decision.conflict ? ' (xung đột cùng ưu tiên)' : ''}.`);
    }
    if (profile.body.plate && pieces.length && !fitPlate(profile.body.plate, pieces))
        problems.push('Chưa xếp được mẻ theo kích thước và khoảng hở đã xác nhận.');
    return problems;
}

// Tính linh kiện còn thiếu sau khi trừ thành phẩm và phần linh kiện đã có nguồn. Phần in lỗi phải bù lại.
export function unmet(s: ProductionSnapshot, item: ProductionItem): {
    componentRevisionId: string;
    quantity: number;
}[] | null {
    const bom = published(s, item.bomRevisionId);
    if (!bom || bom.kind !== 'BOM')
        return null;
    const supplies = s.supplies.filter(x => x.itemId === item.id);
    const finished = supplies.filter(x => x.componentRevisionId === null).reduce((n, x) => n + x.good, 0);
    return bom.body.lines.map(line => ({
        componentRevisionId: line.componentRevisionId,
        quantity: Math.max(0, (item.quantity - finished) * line.quantity - supplies.filter(x => x.componentRevisionId === line.componentRevisionId).reduce((n, x) => n + x.quantity - x.failed, 0))
    }));
}

// Xem còn đủ hàng trong kho hay phải in thêm, rồi xếp lịch cho các mẻ dùng được.
export function buildPlan(s: ProductionSnapshot, itemIds: string[], checkIds: string[], startAt: string): PlanBody {
    const plan: PlanBody = {
        itemIds,
        stocks: [],
        jobs: [],
        blockers: [],
        warnings: ['NO_DUE_DATE: ưu tiên FIFO; chưa có hạn giao được xác nhận.'],
        groupId: null
    };
    // Đơn đặt trước được xét trước để không bị đơn mới chen lên.
    const items = itemIds.map(id => s.items.find(x => x.id === id)).sort((a, b) => Date.parse(a?.placedAt ?? '') - Date.parse(b?.placedAt ?? '') || (a?.orderId ?? '').localeCompare(b?.orderId ?? '') || (a?.id ?? '').localeCompare(b?.id ?? ''));
    const groups = new Set(items.filter((x): x is ProductionItem => !!x).map(x => x.groupId).filter((x): x is string => !!x));
    if (groups.size > 1)
        plan.blockers.push('GROUP_CONFLICT: Không hợp nhất các nhóm đang giữ máy.');
    plan.groupId = [...groups][0] ?? null;

    // Chỉ trừ trên bản tính thử; kho thật chỉ thay đổi khi Admin duyệt.
    const available = new Map(s.inventory.map(x => [x.key, x.available]));
    const needs: {
        itemId: string;
        componentRevisionId: string;
        quantity: number;
    }[] = [];
    for (const item of items) {
        if (!item || !eligible(item) || item.packedAt || item.stockReserved) {
            plan.blockers.push(`ORDER_INELIGIBLE:${item?.id ?? 'missing'}`);
            continue;
        }
        const bom = published(s, item.bomRevisionId);
        if (!bom || bom.kind !== 'BOM') {
            plan.blockers.push(`BOM_NOT_PUBLISHED:${item.sku}`);
            continue;
        }
        const prior = s.supplies.filter(x => x.itemId === item.id);
        const finished = prior.filter(x => x.componentRevisionId === null).reduce((n, x) => n + x.good, 0);
        // Chỉ cấp bộ thành phẩm từ kho khi dòng hàng chưa được cấp linh kiện hoặc mẻ in.
        let newFinished = 0;
        if (!prior.length) {
            const key = finishedStockKey(item.variantId, bom.id);
            if (!available.has(key))
                plan.blockers.push(`INVENTORY_UNKNOWN:${key}`);
            else {
                newFinished = Math.min(item.quantity - finished, available.get(key)!);
                if (newFinished > 0) {
                    plan.stocks.push({ itemId: item.id, componentRevisionId: null, key, quantity: newFinished });
                    available.set(key, available.get(key)! - newFinished);
                }
            }
        }

        // Sau thành phẩm, lấy linh kiện sẵn có; chỉ đưa phần còn thiếu vào nhu cầu in.
        for (const line of bom.body.lines) {
            const c = published(s, line.componentRevisionId);
            if (!c || c.kind !== 'COMPONENT') {
                plan.blockers.push(`COMPONENT_NOT_PUBLISHED:${line.componentRevisionId}`);
                continue;
            }
            let quantity = (item.quantity - finished - newFinished) * line.quantity - prior.filter(x => x.componentRevisionId === c.id).reduce((n, x) => n + x.quantity - x.failed, 0);
            if (quantity <= 0)
                continue;
            const key = componentStockKey(c.id);
            if (!available.has(key))
                plan.blockers.push(`INVENTORY_UNKNOWN:${key}`);
            else {
                const count = Math.min(quantity, available.get(key)!);
                if (count > 0) {
                    plan.stocks.push({ itemId: item.id, componentRevisionId: c.id, key, quantity: count });
                    available.set(key, available.get(key)! - count);
                    quantity -= count;
                }
            }
            if (quantity > 0) {
                if (c.body.routing !== 'PRINTED')
                    plan.blockers.push(`ACCESSORY_WAITING:${c.code}:${quantity}`);
                else
                    needs.push({ itemId: item.id, componentRevisionId: c.id, quantity });
            }
        }
    }

    // Xếp mẻ theo cả lịch máy lẫn lịch thợ, rồi chia sản lượng về từng đơn.
    const calendar = new WorkshopCalendar(s.jobs, Date.parse(startAt));
    plan.blockers.push(...calendar.blockers);
    const nextStart = new Map<string, number>();
    for (const checkId of checkIds) {
        const check = s.checks.find(c => c.id === checkId && !c.revoked);
        if (!check) {
            plan.blockers.push(`CHECK_UNAVAILABLE:${checkId}`);
            continue;
        }
        const problems = checkProblems(check, s);
        if (problems.length) {
            plan.blockers.push(...problems);
            continue;
        }
        const profile = published(s, check.profileRevisionId)!;
        if (profile.kind !== 'PROFILE')
            continue;
        const printer = s.printers.find(p => p.id === profile.printerId);
        if (!printer || printer.status !== 'AVAILABLE')
            plan.blockers.push(`MACHINE_WAITING:${profile.printerId}`);
        const membersFit = check.members.every(m => needs.filter(n => n.componentRevisionId === m.componentRevisionId).reduce((n, x) => n + x.quantity, 0) >= m.quantity);
        if (!membersFit) {
            plan.blockers.push(`CHECK_QUANTITY_MISMATCH:${check.code}`);
            continue;
        }
        const allocations: PlannedJob['allocations'] = [];
        for (const member of check.members) {
            if (!Number.isInteger(member.quantity) || member.quantity < 1)
                problems.push('INVALID_BATCH_QUANTITY');
            let left = member.quantity;
            for (const need of needs.filter(n => n.componentRevisionId === member.componentRevisionId)) {
                const quantity = Math.min(need.quantity, left);
                if (quantity > 0) {
                    allocations.push({ itemId: need.itemId, componentRevisionId: need.componentRevisionId, quantity });
                    need.quantity -= quantity;
                    left -= quantity;
                }
            }
        }
        const materialKey = materialStockKey(profile.body);
        if (!available.has(materialKey))
            plan.blockers.push(`INVENTORY_UNKNOWN:${materialKey}`);
        else if (available.get(materialKey)! < check.materialQuantity)
            plan.blockers.push(`MATERIAL_SHORTAGE:${materialKey}`);
        else
            available.set(materialKey, available.get(materialKey)! - check.materialQuantity);
        const start = nextStart.get(profile.printerId) ?? Date.parse(startAt);
        const reservation = calendar.reserve(profile.printerId, check, start);
        const scheduledStart = Date.parse(reservation.schedule.preparation.startAt);
        const printEnd = Date.parse(reservation.schedule.printing.endAt);
        const finish = Date.parse(reservation.machineEnd);
        const packing = Date.parse(reservation.packingAt);
        plan.jobs.push({
            checkId,
            printerId: profile.printerId,
            resourceSchedule: reservation.schedule,
            startAt: new Date(scheduledStart).toISOString(),
            ...(check.plateReleaseMinutes ? { printEndsAt: new Date(printEnd).toISOString() } : {}),
            finishAt: new Date(finish).toISOString(),
            packingAt: new Date(packing).toISOString(),
            allocations
        });
        nextStart.set(profile.printerId, finish);
    }
    const outstanding = new Map<string, number>();
    for (const need of needs.filter(n => n.quantity > 0))
        outstanding.set(need.componentRevisionId, (outstanding.get(need.componentRevisionId) ?? 0) + need.quantity);
    for (const [componentRevisionId, quantity] of outstanding)
        plan.blockers.push(`TECHNICAL_CHECK_REQUIRED:${componentRevisionId}:${quantity}`);
    if (!plan.stocks.length && !plan.jobs.length && !plan.blockers.length)
        plan.blockers.push('NO_UNCOVERED_DEMAND');
    plan.blockers = [...new Set(plan.blockers)];
    return plan;
}

export function canPack(s: ProductionSnapshot, item: ProductionItem): boolean {
    const bom = published(s, item.bomRevisionId);
    if (!bom || bom.kind !== 'BOM' || !eligible(item))
        return false;
    const supplies = s.supplies.filter(x => x.itemId === item.id);
    const finished = supplies.filter(x => x.componentRevisionId === null).reduce((n, x) => n + x.good, 0);
    return bom.body.lines.every(line => supplies.filter(x => x.componentRevisionId === line.componentRevisionId).reduce((n, x) => n + x.good, 0) >= (item.quantity - finished) * line.quantity);
}

export function hasEarlierUnfinishedOrder(s: ProductionSnapshot, item: ProductionItem, since?: string): boolean {
    if (item.stockReserved) return false;
    const placedAt = Date.parse(item.placedAt);
    return s.items.some(candidate => {
        if (since && Date.parse(candidate.placedAt) < Date.parse(since)) return false;
        if (candidate.orderId === item.orderId || candidate.stockReserved || !eligible(candidate) || candidate.dispatchReadyAt)
            return false;
        if (!candidate.groupId && published(s, candidate.bomRevisionId)?.kind !== 'BOM')
            return false;
        const candidatePlacedAt = Date.parse(candidate.placedAt);
        return candidatePlacedAt < placedAt ||
            (candidatePlacedAt === placedAt && candidate.orderId.localeCompare(item.orderId) < 0);
    });
}

// So hai phương án trên cùng nhóm đơn: xét phần bị chặn, phần còn thiếu và thứ tự đơn trước số mẻ.
export function preferBatchPlan(
    s: ProductionSnapshot,
    itemIds: string[],
    startAt: string,
    preferred: string[],
    alternative: string[]
): string[] {
    const items = s.items.filter(item => itemIds.includes(item.id))
        .sort((a, b) => Date.parse(a.placedAt) - Date.parse(b.placedAt) || a.orderId.localeCompare(b.orderId));
    const orderByItem = new Map(items.map(item => [item.id, item.orderId]));
    const orderIds = [...new Set(items.map(item => item.orderId))];
    const start = Date.parse(startAt);
    function score(ids: string[]) {
        const plan = buildPlan(s, itemIds, ids, startAt);
        const covered = new Map<string, number>();
        const packing = new Map<string, number>();
        for (const job of plan.jobs) {
            for (const allocation of job.allocations) {
                const orderId = orderByItem.get(allocation.itemId)!;
                covered.set(orderId, (covered.get(orderId) ?? 0) + allocation.quantity);
                packing.set(orderId, Math.max(packing.get(orderId) ?? start, Date.parse(job.packingAt)));
            }
        }
        return {
            blockers: plan.blockers.filter(blocker => !blocker.startsWith('TECHNICAL_CHECK_REQUIRED:')).length,
            missing: plan.blockers.filter(blocker => blocker.startsWith('TECHNICAL_CHECK_REQUIRED:')).reduce((sum, blocker) => sum + Number(blocker.split(':').at(-1)), 0),
            covered,
            packing,
            runs: plan.jobs.length,
            lastPacking: Math.max(start, ...packing.values()),
        };
    }
    const a = score(preferred), b = score(alternative);
    const criteria = [
        a.blockers - b.blockers,
        a.missing - b.missing,
        ...orderIds.map(id => (b.covered.get(id) ?? 0) - (a.covered.get(id) ?? 0)),
        ...(!a.missing && !b.missing ? orderIds.map(id => (a.packing.get(id) ?? start) - (b.packing.get(id) ?? start)) : []),
        a.runs - b.runs,
        a.lastPacking - b.lastPacking,
    ];
    return (criteria.find(difference => difference !== 0) ?? 0) > 0 ? alternative : preferred;
}

// Tính phần phải in thêm sau khi đã xét tồn kho và linh kiện đã có nguồn.
function remainingPrintNeeds(s: ProductionSnapshot, itemIds: string[], startAt: string): Map<string, number> {
    const baseline = buildPlan(s, itemIds, [], startAt);
    const outstanding = new Map<string, number>();
    for (const blocker of baseline.blockers) {
        const match = /^TECHNICAL_CHECK_REQUIRED:([^:]+):(\d+)$/.exec(blocker);
        if (match)
            outstanding.set(match[1], (outstanding.get(match[1]) ?? 0) + Number(match[2]));
    }

    return outstanding;
}

// Tìm cách kết hợp các mẻ để đáp ứng phần thiếu, ưu tiên ít mẻ rồi ít thời gian hơn.
export function suggestBatchChecks(s: ProductionSnapshot, itemIds: string[], startAt: string): string[] {
    const outstanding = remainingPrintNeeds(s, itemIds, startAt);
    const componentIds = [...outstanding.keys()].sort();
    if (!componentIds.length)
        return [];
    const initial = componentIds.map(id => outstanding.get(id)!);
    const checks = s.checks.filter(check => !check.revoked && check.members.length > 0 && checkProblems(check, s).length === 0 && check.members.every(member => outstanding.has(member.componentRevisionId)))
        .filter(check => {
            const profile = published(s, check.profileRevisionId);
            return profile?.kind === 'PROFILE' && !!profile.body.plate && s.printers.some(p => p.id === profile.printerId && p.status === 'AVAILABLE');
        })
        .map(check => ({
            id: check.id,
            code: check.code,
            minutes: check.preparationMinutes + check.durationMinutes + Math.max(check.finishingMinutes, check.plateReleaseMinutes ?? 0),
            vector: componentIds.map(id => check.members.find(member => member.componentRevisionId === id)?.quantity ?? 0),
        }))
        .filter(check => check.vector.some(quantity => quantity > 0) && check.vector.every((quantity, index) => quantity <= initial[index]))
        .sort((a, b) => b.vector.filter(quantity => quantity > 0).length - a.vector.filter(quantity => quantity > 0).length ||
            b.vector.reduce((sum, quantity) => sum + quantity, 0) - a.vector.reduce((sum, quantity) => sum + quantity, 0) ||
            a.minutes - b.minutes || a.code.localeCompare(b.code) || a.id.localeCompare(b.id));

    let bestIds: string[] = [];
    let bestRemaining = [...initial];
    let bestMinutes = 0;
    let explored = 0;
    let capped = false;
    const memo = new Map<string, { runs: number; minutes: number }>();
    const path: string[] = [];
    const MAX_SEARCH_STATES = 20_000;
    const MAX_BATCHES = 100;
    // shortcut: dừng sau 20.000 trạng thái; chỉ tăng khi đơn thực tế cần tìm thêm để giảm số mẻ.
    const remainingTotal = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
    const lexicallyBefore = (left: string[], right: string[]) => left.join('\u0000') < right.join('\u0000');

    // Lấy một phương án tham lam trước để vẫn có kết quả khi tìm kiếm chạm giới hạn.
    const greedyRemaining = [...initial];
    const greedyIds: string[] = [];
    let greedyMinutes = 0;
    while (greedyIds.length < MAX_BATCHES) {
        const chosen = checks.find(check => check.vector.every((quantity, index) => quantity <= greedyRemaining[index]));
        if (!chosen)
            break;
        greedyIds.push(chosen.id);
        greedyMinutes += chosen.minutes;
        chosen.vector.forEach((quantity, index) => {
            greedyRemaining[index] -= quantity;
        });
    }
    bestIds = greedyIds;
    bestRemaining = greedyRemaining;
    bestMinutes = greedyMinutes;

    // Đáp ứng được nhiều linh kiện hơn là ưu tiên đầu tiên, rồi mới so số mẻ và thời gian.
    function consider(remaining: number[], minutes: number) {
        const covered = remainingTotal(initial) - remainingTotal(remaining);
        const bestCovered = remainingTotal(initial) - remainingTotal(bestRemaining);
        const isBetter = covered > bestCovered || (covered === bestCovered && (
            path.length < bestIds.length ||
            (path.length === bestIds.length && (
                minutes < bestMinutes ||
                (minutes === bestMinutes && lexicallyBefore(path, bestIds))
            ))
        ));
        if (isBetter) {
            bestIds = [...path];
            bestRemaining = [...remaining];
            bestMinutes = minutes;
        }
    }

    // Thử các cách ghép mẻ; bỏ qua trạng thái đã có cách làm tốt hơn.
    function search(remaining: number[], minutes: number) {
        if (capped)
            return;
        explored += 1;
        if (explored > MAX_SEARCH_STATES) {
            capped = true;
            return;
        }
        consider(remaining, minutes);
        if (remaining.every(quantity => quantity === 0) || path.length >= MAX_BATCHES)
            return;

        const state = remaining.join(',');
        const previous = memo.get(state);
        if (previous && (previous.runs < path.length || (previous.runs === path.length && previous.minutes <= minutes)))
            return;
        memo.set(state, { runs: path.length, minutes });

        // Xét linh kiện có ít lựa chọn trước để giảm số nhánh phải thử.
        let choices: typeof checks | null = null;
        for (let index = 0; index < remaining.length; index += 1) {
            if (remaining[index] === 0)
                continue;
            const fitting = checks.filter(check => check.vector[index] > 0 && check.vector.every((quantity, part) => quantity <= remaining[part]));
            if (!fitting.length)
                continue;
            if (!choices || fitting.length < choices.length)
                choices = fitting;
        }
        if (!choices)
            return;
        for (const check of choices) {
            const next = remaining.map((quantity, index) => quantity - check.vector[index]);
            path.push(check.id);
            search(next, minutes + check.minutes);
            path.pop();
            if (capped)
                return;
        }
    }

    search(initial, 0);
    const selected = preferBatchPlan(s, itemIds, startAt, bestIds, greedyIds);
    if (selected.length < 2)
        return selected;

    const ranks = new Map(s.items.map(item => [item.id, item]));
    const planned = buildPlan(s, itemIds, selected, startAt);
    const priorities = planned.jobs.map(job => {
        const orders = job.allocations.map(a => ranks.get(a.itemId)!);
        const first = orders.sort((a, b) => Date.parse(a.placedAt) - Date.parse(b.placedAt) || a.orderId.localeCompare(b.orderId))[0];
        return { checkId: job.checkId, placedAt: Date.parse(first.placedAt), orderId: first.orderId };
    });
    const ordered = priorities.sort((a, b) => a.placedAt - b.placedAt || a.orderId.localeCompare(b.orderId)).map(job => job.checkId);
    return preferBatchPlan(s, itemIds, startAt, selected, ordered);
}

// Băm chuỗi ngắn thuần túy để đặt mã mẻ tự động (không phụ thuộc Node crypto trong domain).
function shortCodeHash(input: string): string {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

// Tạo khóa chuẩn để so sánh hai mẻ có cùng cấu hình máy và cùng danh sách linh kiện hay không.
function batchSignature(profileRevisionId: string, members: { componentRevisionId: string; quantity: number }[]): string {
    const sorted = [...members]
        .sort((a, b) => a.componentRevisionId.localeCompare(b.componentRevisionId))
        .map(m => `${m.componentRevisionId}:${m.quantity}`)
        .join(',');
    return `${profileRevisionId}|${sorted}`;
}

/**
 * Tự gom các linh kiện còn thiếu vào chung bàn in theo đúng vật liệu/màu/công nghệ.
 * Luôn xếp linh kiện của đơn đặt trước (FIFO) trước rồi mới lấp khoảng trống bằng đơn sau.
 */
export function planDynamicBatches(s: ProductionSnapshot, itemIds: string[], startAt: string): TechnicalCheckInput[] {
    const outstanding = remainingPrintNeeds(s, itemIds, startAt);
    if (!outstanding.size) return [];

    // Giữ thứ tự linh kiện theo thứ tự đơn FIFO để đơn cũ luôn lên bàn in trước.
    const fifoComponentOrder: string[] = [];
    const seenComp = new Set<string>();
    const fifoItems = itemIds
        .map(id => s.items.find(x => x.id === id))
        .filter((x): x is ProductionItem => !!x)
        .sort((a, b) => Date.parse(a.placedAt) - Date.parse(b.placedAt) || a.orderId.localeCompare(b.orderId) || a.id.localeCompare(b.id));
    for (const item of fifoItems) {
        const bom = published(s, item.bomRevisionId);
        if (!bom || bom.kind !== 'BOM') continue;
        for (const line of bom.body.lines) {
            if (outstanding.has(line.componentRevisionId) && !seenComp.has(line.componentRevisionId)) {
                seenComp.add(line.componentRevisionId);
                fifoComponentOrder.push(line.componentRevisionId);
            }
        }
    }
    for (const id of outstanding.keys()) {
        if (!seenComp.has(id)) fifoComponentOrder.push(id);
    }

    // Các mẻ đã có sẵn trên hệ thống để tái sử dụng, tránh tạo trùng.
    const existingSignatures = new Set(
        s.checks
            .filter(check => !check.revoked && checkProblems(check, s).length === 0)
            .map(check => batchSignature(check.profileRevisionId, check.members)),
    );

    const availableProfiles = s.revisions.filter(
        (r): r is Extract<Revision, { kind: 'PROFILE' }> =>
            r.kind === 'PROFILE' &&
            r.status === 'PUBLISHED' &&
            !!r.body.plate &&
            s.printers.some(p => p.id === r.printerId && p.status === 'AVAILABLE'),
    );

    const generated: TechnicalCheckInput[] = [];
    const remaining = new Map(outstanding);

    // Tạo đối tượng mẻ kiểm tra hợp lệ từ danh sách linh kiện vừa xếp lên bàn.
    const makeBatch = (
        profile: Extract<Revision, { kind: 'PROFILE' }>,
        members: { componentRevisionId: string; quantity: number }[],
    ): TechnicalCheckInput => {
        const sortedMembers = [...members].sort((a, b) => a.componentRevisionId.localeCompare(b.componentRevisionId));
        const units = sortedMembers.reduce((sum, m) => sum + m.quantity, 0);
        const resin = profile.body.technology === 'SLA';
        const maxHeight = sortedMembers.reduce((max, m) => {
            const comp = published(s, m.componentRevisionId);
            const h = comp?.kind === 'COMPONENT' ? comp.body.envelope?.height ?? 40 : 40;
            return Math.max(max, h);
        }, 30);
        const sig = batchSignature(profile.id, sortedMembers);
        const hash = shortCodeHash(sig);
        const code = `AUTO-${resin ? 'SLA' : 'FDM'}-${hash}`;
        // Thời gian và vật liệu ở đây là ước lượng theo số linh kiện/chiều cao,
        // không phải kết quả từ model Ridge dự đoán STL.
        return {
            code,
            profileRevisionId: profile.id,
            members: sortedMembers,
            durationMinutes: resin ? Math.max(60, Math.round(maxHeight * 2.2)) : Math.max(25, units * 25),
            preparationMinutes: 10,
            plateReleaseMinutes: resin ? 30 : 5,
            finishingMinutes: (resin ? 30 : 5) + units * 3,
            materialQuantity: Math.max(5, units * (resin ? 12 : 10)),
            evidenceCode: `AUTO-PLATE-${hash}`,
            resourcesConfirmed: true,
        };
    };

    for (const profile of availableProfiles) {
        const key = compatibilityKey(profile.body);
        const groupIds = fifoComponentOrder.filter(id => {
            const comp = published(s, id);
            return comp?.kind === 'COMPONENT' && comp.body.routing === 'PRINTED' && compatibilityKey(comp.body) === key;
        });
        if (!groupIds.length) continue;

        let guard = 0;
        while (groupIds.some(id => (remaining.get(id) ?? 0) > 0) && guard < 100) {
            guard += 1;
            const plateMembers = new Map<string, number>();
            let addedAny = false;

            // Xếp lần lượt theo thứ tự FIFO; nếu món lớn không vừa sẽ thử lấp khoảng trống bằng món nhỏ hơn.
            let progress = true;
            while (progress) {
                progress = false;
                for (const compId of groupIds) {
                    const left = remaining.get(compId) ?? 0;
                    if (left <= 0) continue;
                    const candidateMap = new Map(plateMembers);
                    candidateMap.set(compId, (candidateMap.get(compId) ?? 0) + 1);
                    const candidateMembers = [...candidateMap.entries()].map(([componentRevisionId, quantity]) => ({ componentRevisionId, quantity }));
                    const candidate = makeBatch(profile, candidateMembers);
                    if (checkProblems(candidate, s).length === 0) {
                        plateMembers.set(compId, (plateMembers.get(compId) ?? 0) + 1);
                        remaining.set(compId, left - 1);
                        addedAny = true;
                        progress = true;
                    }
                }
            }

            if (!addedAny) break;
            const finalMembers = [...plateMembers.entries()].map(([componentRevisionId, quantity]) => ({ componentRevisionId, quantity }));
            const sig = batchSignature(profile.id, finalMembers);
            if (!existingSignatures.has(sig)) {
                existingSignatures.add(sig);
                generated.push(makeBatch(profile, finalMembers));
            }
        }
    }

    return generated;
}
