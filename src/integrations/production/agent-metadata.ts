// Chỉ lấy thông tin kỹ thuật cần gửi cho AI, không gửi toàn bộ dữ liệu xưởng.
import type { ProductionSnapshot } from '../../contracts/production';
import { eligible } from '../../domain/production/planning';

export function agentMetadata(snapshot: ProductionSnapshot, scope: string[]) {
  const itemIds = new Set(scope);

  return {
    // Chỉ lấy dòng hàng trong phạm vi, đủ điều kiện và chưa được giữ tồn/đóng gói.
    items: snapshot.items.filter(item => itemIds.has(item.id) && eligible(item) && !item.packedAt && !item.stockReserved)
      .map(({ id, variantId, quantity, bomRevisionId, groupId, placedAt }) => ({ id, variantId, quantity, bomRevisionId, groupId, placedAt })),

    // Chỉ dùng bản kỹ thuật đã công bố và các trường cần để xếp mẻ.
    revisions: snapshot.revisions.filter(revision => revision.status === 'PUBLISHED').map(revision => {
      const base = { id: revision.id, kind: revision.kind, revision: revision.revision };
      if (revision.kind === 'BOM') return { ...base, variantId: revision.variantId, lines: revision.body.lines };
      const { technology, material, color, appearance } = revision.body;
      if (revision.kind === 'COMPONENT') {
        const { routing, objectsPerUnit, mirrorRequired } = revision.body;
        return { ...base, routing, objectsPerUnit, mirrorRequired, technology, material, color, appearance };
      }
      return { ...base, printerId: revision.printerId, technology, material, color, appearance };
    }),

    // Tồn khả dụng và mẻ hợp lệ giúp AI đề xuất dựa trên nguồn lực đã có.
    inventory: snapshot.inventory.map(({ key, available, revision }) => ({ key, available, revision })),
    checks: snapshot.checks.filter(check => !check.revoked).map(check => ({
      id: check.id,
      profileRevisionId: check.profileRevisionId,
      members: check.members,
      durationMinutes: check.durationMinutes,
      preparationMinutes: check.preparationMinutes,
      plateReleaseMinutes: check.plateReleaseMinutes,
      finishingMinutes: check.finishingMinutes,
      materialQuantity: check.materialQuantity,
    })),
    printers: snapshot.printers.map(({ id, technology, status }) => ({ id, technology, status })),
    supplies: snapshot.supplies.filter(supply => itemIds.has(supply.itemId))
      .map(({ itemId, componentRevisionId, quantity, good, failed }) => ({ itemId, componentRevisionId, quantity, good, failed })),
    holds: snapshot.holds.map(({ printerId, groupId }) => ({ printerId, groupId })),
  };
}
