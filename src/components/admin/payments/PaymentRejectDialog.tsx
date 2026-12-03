'use client';
// Hộp thoại từ chối thanh toán kèm mẫu lý do nhanh và lựa chọn xử lý đơn đi kèm (chỉ ADMIN).

import type { PaymentRejectionOrderAction } from '../../../contracts/orders';
import { formatVND } from '../../../lib/format';
import type { PaymentItem } from '../admin.types';
import { Button, Dialog } from '../ui';

export const PAYMENT_REJECTION_PRESETS = [
  {
    label: 'Chuyển khoản thiếu',
    reason: 'Khách chuyển khoản thiếu; cần chuyển bổ sung và khai báo lại.',
  },
  {
    label: 'Chưa thấy tiền về',
    reason: 'Chưa tìm thấy tiền vào tài khoản; cần kiểm tra và khai báo lại.',
  },
  {
    label: 'Thông tin chưa khớp',
    reason: 'Thông tin chuyển khoản chưa khớp với đơn; cần kiểm tra và khai báo lại.',
  },
] as const;

const REJECTION_ACTION_OPTIONS: readonly {
  value: PaymentRejectionOrderAction;
  title: string;
  description: string;
  submitLabel: string;
}[] = [
  {
    value: 'KEEP_OPEN',
    title: 'Giữ đơn chờ thanh toán',
    description: 'Dùng khi khách chuyển khoản thiếu hoặc khai báo nhầm để khách bổ sung và khai báo lại.',
    submitLabel: 'Từ chối thanh toán',
  },
  {
    value: 'CANCEL_ORDER',
    title: 'Từ chối & Hủy đơn',
    description: 'Chuyển đơn sang Đã hủy và vẫn giữ hiển thị trong danh sách đơn để đối chiếu.',
    submitLabel: 'Từ chối & Hủy đơn',
  },
  {
    value: 'ARCHIVE_ORDER',
    title: 'Từ chối, Hủy & Xóa khỏi danh sách',
    description: 'Dùng khi khách bấm "Tôi đã chuyển khoản" nhưng không chuyển tiền / đơn spam (vẫn lưu lịch sử DB).',
    submitLabel: 'Từ chối & Xóa đơn',
  },
];

export interface PaymentRejectDialogProps {
  payment: PaymentItem;
  busy: boolean;
  reason: string;
  orderAction: PaymentRejectionOrderAction;
  actionError: string;
  onReasonChange: (reason: string) => void;
  onOrderActionChange: (action: PaymentRejectionOrderAction) => void;
  onClose: () => void;
  onSubmit: (orderAction: PaymentRejectionOrderAction) => void;
}

export function PaymentRejectDialog({
  payment,
  busy,
  reason,
  orderAction,
  actionError,
  onReasonChange,
  onOrderActionChange,
  onClose,
  onSubmit,
}: PaymentRejectDialogProps) {
  const activeOption = REJECTION_ACTION_OPTIONS.find((option) => option.value === orderAction) ?? REJECTION_ACTION_OPTIONS[0];

  return (
    <Dialog open title="Từ chối thanh toán" onClose={() => { if (!busy) onClose(); }}>
      <div className="space-y-4">
        <p className="text-sm text-admin-secondary">
          Đơn hàng <span className="font-mono font-medium text-admin-text">{payment.orderNumber}</span> · <span className="font-semibold tabular-nums text-admin-text">{formatVND(payment.amount)}</span>
        </p>

        <div className="space-y-2">
          <p className="text-xs font-medium text-admin-secondary">Chọn nhanh lý do</p>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_REJECTION_PRESETS.map((preset) => (
              <Button
                key={preset.label}
                type="button"
                variant={reason === preset.reason ? 'primary' : 'secondary'}
                className="min-h-9 px-3 text-xs"
                disabled={busy}
                onClick={() => onReasonChange(preset.reason)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="payment-rejection-reason" className="block text-xs font-medium text-admin-secondary">Lý do từ chối</label>
          <textarea
            id="payment-rejection-reason"
            maxLength={2000}
            rows={3}
            value={reason}
            onChange={(event) => onReasonChange(event.target.value)}
            className="min-h-20 w-full rounded-md border border-admin-border bg-admin-surface px-3 py-2 text-sm text-admin-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
          />
          <p className="text-xs text-admin-muted">Khách hàng sẽ thấy lý do này. Bạn có thể ghi rõ số tiền còn thiếu nếu khách chuyển thiếu.</p>
        </div>

        <fieldset className="space-y-2 rounded-md border border-admin-border bg-admin-subtle p-3">
          <legend className="px-1 text-xs font-medium text-admin-secondary">Xử lý đơn hàng sau khi từ chối</legend>
          <div className="space-y-2">
            {REJECTION_ACTION_OPTIONS.map((option) => (
              <label key={option.value} className="flex cursor-pointer items-start gap-2.5 rounded-md border border-transparent p-1.5 text-sm hover:border-admin-border">
                <input
                  type="radio"
                  name="payment-rejection-order-action"
                  value={option.value}
                  checked={orderAction === option.value}
                  disabled={busy}
                  onChange={() => onOrderActionChange(option.value)}
                  className="mt-1"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-admin-text">{option.title}</span>
                  <span className="block text-xs leading-5 text-admin-muted">{option.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {actionError && <p role="alert" className="text-sm text-admin-danger">{actionError}</p>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-admin-border pt-3">
          <Button disabled={busy} onClick={onClose}>Hủy</Button>
          <Button variant="danger" disabled={busy || !reason.trim()} onClick={() => onSubmit(orderAction)}>
            {busy ? 'Đang lưu…' : activeOption.submitLabel}
          </Button>
        </footer>
      </div>
    </Dialog>
  );
}
