// Các hàm thuần định dạng thời gian giờ Việt Nam, trạng thái kế hoạch, lý do chặn và tóm tắt dòng đơn cho bàn sản xuất.

import type { ProductionItem, ProductionPlan, ProductionWorkspace } from '../../../contracts/production';
import { canPack, componentStockKey, finishedStockKey, hasEarlierUnfinishedOrder, unmet } from '../../../domain/production/planning';
import { shortOrderNumber } from '../../../lib/format';

const VIETNAM_OFFSET_MS = 7 * 60 * 60_000;
const DATETIME_LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const PLAN_STATUS_LABEL: Record<string, string> = {
  WAITING_DATA: 'Thiếu dữ liệu',
  PENDING_APPROVAL: 'Chờ duyệt',
  APPROVED: 'Đã tạo mẻ in',
  REJECTED: 'Đã từ chối',
  STALE: 'Cần lập lại',
  SUPERSEDED: 'Đã thay thế',
};

export function planTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'accent' {
  if (status === 'APPROVED') return 'success';
  if (status === 'REJECTED') return 'danger';
  if (status === 'WAITING_DATA' || status === 'STALE') return 'warning';
  if (status === 'PENDING_APPROVAL') return 'accent';
  return 'neutral';
}

export function formatLocalDate(value: string): string {
  return new Date(value).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDay(value: string): string {
  return new Date(value).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
  });
}

export function toVietnamDateTimeInput(value: string | number, offsetMinutes = 0): string {
  const epoch = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(epoch)) return '';
  return new Date(epoch + VIETNAM_OFFSET_MS + offsetMinutes * 60_000).toISOString().slice(0, 16);
}

export function parseVietnamDateTimeInput(value: string): string | null {
  const trimmed = value.trim();
  if (!DATETIME_LOCAL_PATTERN.test(trimmed)) return null;
  const epoch = Date.parse(`${trimmed}:00+07:00`);
  return Number.isFinite(epoch) ? new Date(epoch).toISOString() : null;
}

export function formatDuration(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return 'Chưa rõ';
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return hours > 0 ? (rem > 0 ? `${hours}g ${rem}p` : `${hours}g`) : `${rem}p`;
}

export function orderAdminHref(orderNumber: string): string {
  return `/admin?tab=ORDERS&order=${encodeURIComponent(orderNumber)}`;
}

export function describePlanningMode(agent?: ProductionWorkspace['agent']): { label: string; detail: string } {
  if (agent?.status === 'CONFIGURED') {
    return {
      label: 'Có hỗ trợ AI đề xuất nháp (tự dự phòng bằng bộ tối ưu nội bộ)',
      detail: 'Chỉ tạo bản nháp chờ kiểm tra; mọi mẻ in chỉ được tạo khi chủ xưởng bấm duyệt.',
    };
  }
  return {
    label: 'Bộ tối ưu nội bộ của xưởng',
    detail: 'Tính phương án trực tiếp từ máy in, định mức và tồn kho trong hệ thống; không gửi dữ liệu ra ngoài.',
  };
}

export function describePackingWaitReason(workspace: ProductionWorkspace, item: ProductionItem): string | null {
  const waitsForEarlier = hasEarlierUnfinishedOrder(workspace, item, workspace.planningSince);
  const hasOpenJob = workspace.jobs.some(
    (job) => job.supplies.some((supply) => supply.itemId === item.id) && !['COMPLETED', 'FAILED', 'CANCELLED'].includes(job.status),
  );
  if (hasOpenJob) {
    return 'Đang chờ mẻ in hoàn tất và đạt kiểm tra chất lượng ở mục In và kiểm tra.';
  }
  if (!canPack(workspace, item)) {
    const hasFailedSupply = workspace.supplies.some((s) => s.itemId === item.id && s.failed > 0);
    if (hasFailedSupply) {
      return 'Chưa đủ sản phẩm đạt kiểm tra vì có bản in lỗi; cần lập phương án in bù ở mục Lập kế hoạch.';
    }
    return 'Chưa đủ sản phẩm đạt kiểm tra chất lượng để đóng gói.';
  }
  if (waitsForEarlier) {
    return 'Đang chờ đóng gói xong các đơn đặt trước.';
  }
  return null;
}

const BLOCKER_LABELS: Record<string, string> = {
  SCHEDULE_UNCONFIRMED: 'Bấm Lập lại phương án để cập nhật lịch mới',
  ACTIVE_JOB_OVERRUN: 'Mẻ in cũ chưa đóng (hãy bấm Lập lại phương án)',
  RESOURCE_SCHEDULE_UNKNOWN: 'Mẻ in cũ thiếu lịch nguồn lực (hãy bấm Lập lại phương án)',
  BOM_NOT_PUBLISHED: 'Thiếu định mức sản phẩm',
  COMPONENT_NOT_PUBLISHED: 'Linh kiện chưa công bố',
  INVENTORY_UNKNOWN: 'Chưa kiểm kê tồn kho',
  TECHNICAL_CHECK_REQUIRED: 'Thiếu mẻ in tương thích',
  ACCESSORY_WAITING: 'Thiếu vật tư/phụ kiện mua ngoài',
  MACHINE_WAITING: 'Máy in đang bận hoặc chưa bật sẵn sàng',
  MATERIAL_SHORTAGE: 'Không đủ vật liệu trong kho',
  SCHEDULE_CONFLICT: 'Trùng lịch máy in',
  GROUP_CONFLICT: 'Khác nhóm giữ máy',
  ORDER_INELIGIBLE: 'Đơn chưa đủ điều kiện in',
  PROFILE_NOT_PUBLISHED: 'Thiếu cấu hình máy in',
  NO_UNCOVERED_DEMAND: 'Đã đủ hàng trong kho',
};

export function describePlanBlocker(workspace: ProductionWorkspace, code: string): string {
  const [kind, ...details] = code.split(':');
  if (kind === 'INVENTORY_UNKNOWN' || kind === 'MATERIAL_SHORTAGE') {
    const [stockKind, ref, ...rest] = details;
    if (stockKind === 'material') return `${BLOCKER_LABELS[kind]} · ${[ref, ...rest].filter(Boolean).join(' ')}`;
    if (stockKind === 'component') {
      const comp = workspace.revisions.find((r) => r.id === ref && r.kind === 'COMPONENT');
      return `${BLOCKER_LABELS[kind]} · ${comp?.kind === 'COMPONENT' ? comp.body.name : 'linh kiện'}`;
    }
    if (stockKind === 'finished') {
      const variant = workspace.variants.find((v) => v.id === ref);
      return `${BLOCKER_LABELS[kind]} · ${variant?.name ?? 'thành phẩm'}`;
    }
  }
  const refLabel = details
    .map((v) => {
      const comp = workspace.revisions.find((r) => r.id === v && r.kind === 'COMPONENT');
      return workspace.variants.find((x) => x.id === v || x.sku === v)?.name
        ?? workspace.printers.find((p) => p.id === v)?.name
        ?? (comp?.kind === 'COMPONENT' ? comp.body.name : undefined)
        ?? v;
    })
    .filter(Boolean)
    .join(', ');
  return refLabel ? `${BLOCKER_LABELS[kind] ?? kind} · ${refLabel}` : BLOCKER_LABELS[kind] ?? kind;
}

export function getPlanOrderLabel(workspace: ProductionWorkspace, itemId: string): string {
  const item = workspace.items.find((c) => c.id === itemId);
  return item ? shortOrderNumber(item.orderNumber) : 'Đơn';
}

export function getPlanOrderNumber(workspace: ProductionWorkspace, itemId: string): string | null {
  return workspace.items.find((c) => c.id === itemId)?.orderNumber ?? null;
}

export function getPlanComponentName(workspace: ProductionWorkspace, revisionId: string): string {
  const rev = workspace.revisions.find((c) => c.id === revisionId);
  return rev?.kind === 'COMPONENT' ? rev.body.name : 'Linh kiện';
}

export function buildCompactPlanItemRow(workspace: ProductionWorkspace, itemId: string, plan: ProductionPlan) {
  const item = workspace.items.find((c) => c.id === itemId);
  if (!item) return null;
  const variant = workspace.variants.find((v) => v.id === item.variantId);
  const bom = item.bomRevisionId
    ? workspace.revisions.find((r) => r.id === item.bomRevisionId && r.kind === 'BOM' && r.status === 'PUBLISHED')
    : undefined;
  const inventoryMap = new Map((workspace.inventory ?? []).map((entry) => [entry.key, entry.available]));
  const suppliesList = workspace.supplies ?? [];
  const plannedStocks = plan.body.stocks.filter((s) => s.itemId === item.id);
  const stockCount = plannedStocks.reduce((n, s) => n + s.quantity, 0);
  const planJobs = plan.body.jobs.filter((job) => job.allocations.some((a) => a.itemId === item.id));
  const plannedUnits = planJobs.reduce(
    (n, job) => n + job.allocations.filter((a) => a.itemId === item.id).reduce((acc, a) => acc + a.quantity, 0),
    0,
  );

  const unmetLines = bom ? unmet({ ...workspace, inventory: workspace.inventory ?? [], supplies: suppliesList }, item) : null;
  const plannedFinished = plannedStocks.filter((s) => s.componentRevisionId === null).reduce((n, s) => n + s.quantity, 0);
  const missingUnits = bom?.kind === 'BOM'
    ? bom.body.lines.reduce((sum, line) => {
      const priorLine = unmetLines?.find((e) => e.componentRevisionId === line.componentRevisionId)?.quantity ?? 0;
      const plannedComp = plannedStocks
        .filter((s) => s.componentRevisionId === line.componentRevisionId)
        .reduce((n, s) => n + s.quantity, 0);
      return sum + Math.max(0, priorLine - plannedFinished * line.quantity - plannedComp);
    }, 0)
    : null;

  const latestPacking = planJobs.length > 0
    ? new Date(Math.max(...planJobs.map((j) => Date.parse(j.packingAt)))).toISOString()
    : null;
  const finishedAvail = bom ? inventoryMap.get(finishedStockKey(item.variantId, bom.id)) : undefined;
  const missingInv = bom?.kind === 'BOM' && (
    finishedAvail === undefined || bom.body.lines.some((l) => inventoryMap.get(componentStockKey(l.componentRevisionId)) === undefined)
  );

  return {
    fullOrderNumber: item.orderNumber,
    orderNumber: shortOrderNumber(item.orderNumber),
    name: variant?.name ?? item.sku,
    quantity: item.quantity,
    stockCount,
    plannedUnits,
    missingUnits,
    missingInv,
    latestPacking,
    hasBom: !!bom,
  };
}
