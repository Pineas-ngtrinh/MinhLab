'use client';
// Bộ nối hộp thoại giao việc tùy chọn cho 4 loại đích sản xuất (Mẻ catalogue, Đóng gói catalogue, Mẻ custom, Đóng gói custom).

import type { CustomBatch, CustomProductionItem } from '../../../contracts/custom-production';
import type { ProductionItem, ProductionJob, ProductionWorkspace } from '../../../contracts/production';
import { shortOrderNumber } from '../../../lib/format';
import { AssignWorkDialog } from './AssignWorkDialog';
import type { Command } from './ProductionForms';

export type ProductionAssignTarget =
  | { kind: 'JOB'; job: ProductionJob; step: 'PRINT' | 'QC' }
  | { kind: 'PACKING'; item: ProductionItem }
  | { kind: 'CUSTOM_BATCH'; batch: CustomBatch; step: 'PRINT' | 'QC' }
  | { kind: 'CUSTOM_PACKING'; item: CustomProductionItem };

export function ProductionAssignModal({
  target,
  data,
  busy,
  onClose,
  send,
}: {
  target: ProductionAssignTarget;
  data: ProductionWorkspace;
  busy: boolean;
  onClose: () => void;
  send: Command;
}) {
  const taskLabel =
    target.kind === 'JOB'
      ? `Mẻ #${target.job.id.slice(0, 6)}`
      : target.kind === 'PACKING'
        ? `${shortOrderNumber(target.item.orderNumber)} · ${data.variants.find((v) => v.id === target.item.variantId)?.name ?? target.item.sku}`
        : target.kind === 'CUSTOM_BATCH'
          ? `Mẻ in theo tệp #${target.batch.id.slice(0, 6)}`
          : `${shortOrderNumber(target.item.orderNumber)} · In theo tệp`;

  const stepLabel =
    target.kind === 'JOB' || target.kind === 'CUSTOM_BATCH'
      ? (target.step === 'PRINT' ? 'Chạy máy in' : 'Kiểm tra chất lượng (QC)')
      : 'Đóng gói';

  const currentAssigneeId =
    target.kind === 'JOB'
      ? (target.step === 'PRINT' ? (target.job.assignedOperatorId ?? null) : (target.job.assignedQcId ?? null))
      : target.kind === 'PACKING'
        ? (target.item.assignedPackerId ?? null)
        : target.kind === 'CUSTOM_BATCH'
          ? (target.step === 'PRINT' ? (target.batch.assignedOperatorId ?? null) : (target.batch.assignedQcId ?? null))
          : (target.item.assignedPackerId ?? null);

  return (
    <AssignWorkDialog
      taskLabel={taskLabel}
      stepLabel={stepLabel}
      currentAssigneeId={currentAssigneeId}
      operators={data.operators ?? []}
      busy={busy}
      onClose={onClose}
      onSubmit={async (assigneeId, reason) => {
        if (target.kind === 'JOB') {
          return send({ action: 'ASSIGN_JOB', id: target.job.id, step: target.step, assigneeId, expectedAssignmentVersion: target.job.assignmentVersion, reason });
        }
        if (target.kind === 'PACKING') {
          return send({ action: 'ASSIGN_PACKING', id: target.item.id, assigneeId, expectedAssignmentVersion: target.item.assignmentVersion, reason });
        }
        if (target.kind === 'CUSTOM_BATCH') {
          return send({ action: 'CUSTOM_ASSIGN_BATCH', id: target.batch.id, step: target.step, assigneeId, expectedAssignmentVersion: target.batch.assignmentVersion, reason });
        }
        return send({ action: 'CUSTOM_ASSIGN_PACKING', id: target.item.id, assigneeId, expectedAssignmentVersion: target.item.assignmentVersion, reason });
      }}
    />
  );
}
