'use client';
// Hộp thoại đối chiếu khai báo và ảnh chứng từ VietQR của khách hàng (chỉ ADMIN).

import { AlertCircle, ExternalLink } from 'lucide-react';
import { formatVND } from '../../../lib/format';
import type { PaymentItem } from '../admin.types';
import { Button, Dialog } from '../ui';
import { formatAdminTime } from '../orders/order-helpers';

export interface PaymentReviewDialogProps {
  payment: PaymentItem;
  busy: boolean;
  actionError: string;
  onClose: () => void;
  onRejectClick: () => void;
  onVerify: () => Promise<boolean>;
}

export function PaymentReviewDialog({
  payment,
  busy,
  actionError,
  onClose,
  onRejectClick,
  onVerify,
}: PaymentReviewDialogProps) {
  return (
    <Dialog open title="Đối chiếu thanh toán" onClose={onClose}>
      <div className="space-y-4">
        <header className="border-b border-admin-border pb-3">
          <p className="text-xs text-admin-secondary">Mã đơn hàng cần đối chiếu</p>
          <p className="mt-1 break-all font-mono text-sm font-medium tabular-nums text-admin-text">{payment.orderNumber}</p>
        </header>

        <dl className="grid gap-y-2 text-sm sm:grid-cols-[150px_1fr]">
          <dt className="text-admin-muted">Số tiền cần kiểm tra</dt>
          <dd className="text-xl font-semibold tabular-nums text-admin-text">{formatVND(payment.amount)}</dd>
          <dt className="text-admin-muted">Mã giao dịch</dt>
          <dd className="break-all font-mono text-admin-text">{payment.transactionReference || 'Chưa cung cấp'}</dd>
          <dt className="text-admin-muted">Người chuyển</dt>
          <dd className="text-admin-text">{payment.senderAccountName && payment.senderAccountName !== 'N/A' ? payment.senderAccountName : 'Chưa cung cấp'}</dd>
          <dt className="text-admin-muted">Ngân hàng</dt>
          <dd className="text-admin-text">{payment.bankName && payment.bankName !== 'N/A' ? payment.bankName : 'Chưa cung cấp'}</dd>
          <dt className="text-admin-muted">Khai báo lúc</dt>
          <dd className="text-admin-text">{formatAdminTime(payment.transferredAt)}</dd>
          {payment.rejectionReason && (
            <>
              <dt className="text-admin-muted">Lý do từ chối</dt>
              <dd className="break-words text-admin-danger">{payment.rejectionReason}</dd>
            </>
          )}
        </dl>

        {payment.attachments.some((url) => /^(https?:)?\/\//i.test(url)) && (
          <div role="note" className="flex gap-2 rounded-md border border-admin-warning-border bg-admin-warning-soft p-3 text-xs leading-5 text-admin-warning">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Ảnh chứng từ cũ dùng liên kết Cloudinary công khai nên người có liên kết đều xem được. Tránh chia sẻ ảnh có thông tin ngân hàng cá nhân.</span>
          </div>
        )}

        <div className="space-y-2 rounded-md border border-admin-border p-3 text-sm">
          {payment.attachments.length ? payment.attachments.map((url, index) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-2 text-admin-accent underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
            >
              Xem ảnh chứng từ {index + 1}<ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
          )) : (
            <p className="text-xs leading-5 text-admin-secondary">
              Chưa có ảnh chứng từ. Ảnh riêng tư sẽ hiển thị sau khi hệ thống quét tệp xác nhận an toàn. Hãy tải lại danh sách nếu khách vừa gửi chứng từ.
            </p>
          )}
          <p className="text-xs leading-5 text-admin-muted">Kiểm tra giao dịch trong tài khoản ngân hàng của xưởng trước khi xác nhận thanh toán.</p>
        </div>

        {actionError && <p role="alert" className="text-sm text-admin-danger">{actionError}</p>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-admin-border pt-3">
          <Button disabled={busy} onClick={onClose}>Đóng</Button>
          {payment.verificationStatus === 'PENDING' && (
            <>
              <Button variant="danger" disabled={busy} onClick={onRejectClick}>Từ chối / CK thiếu</Button>
              <Button variant="primary" disabled={busy} onClick={() => void onVerify().then((ok) => { if (ok) onClose(); })}>
                {busy ? 'Đang lưu…' : 'Đã đối chiếu, xác nhận tiền về'}
              </Button>
            </>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
