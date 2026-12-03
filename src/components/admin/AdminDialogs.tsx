'use client';
// Điều phối 3 hộp thoại quản trị: đối chiếu thanh toán, từ chối thanh toán và chi tiết/hoàn tiền đơn hàng.

import { useState } from 'react';
import type { PaymentRejectionOrderAction } from '../../contracts/orders';
import type { OrderItemAdmin, OrderReturnAction, PaymentItem } from './admin.types';
import { OrderDetailsDialog } from './orders/OrderDetailsDialog';
import { PAYMENT_REJECTION_PRESETS, PaymentRejectDialog } from './payments/PaymentRejectDialog';
import { PaymentReviewDialog } from './payments/PaymentReviewDialog';

export interface AdminDialogsProps {
  selectedReceiptPayment: PaymentItem | null;
  setSelectedReceiptPayment: (payment: PaymentItem | null) => void;
  rejectingPayment: PaymentItem | null;
  setRejectingPayment: (payment: PaymentItem | null) => void;
  rejectionReasonInput: string;
  setRejectionReasonInput: (reason: string) => void;
  selectedOrderDetails: OrderItemAdmin | null;
  verifyingOrderNum: string | null;
  setSelectedOrderDetails: (order: OrderItemAdmin | null) => void;
  handleVerifyPayment: (payment: PaymentItem) => Promise<boolean>;
  handleRejectPayment: (orderAction?: PaymentRejectionOrderAction) => Promise<void>;
  canProcessReturns: boolean;
  updatingReturnOrderNumber: string | null;
  handleOrderReturnAction: (number: string, action: OrderReturnAction) => Promise<boolean>;
  actionError: string;
}

export function AdminDialogs({
  selectedReceiptPayment,
  setSelectedReceiptPayment,
  rejectingPayment,
  setRejectingPayment,
  rejectionReasonInput,
  setRejectionReasonInput,
  selectedOrderDetails,
  verifyingOrderNum,
  setSelectedOrderDetails,
  handleVerifyPayment,
  handleRejectPayment,
  canProcessReturns,
  updatingReturnOrderNumber,
  handleOrderReturnAction,
  actionError,
}: AdminDialogsProps) {
  const [rejectOrderActionState, setRejectOrderActionState] = useState<{ key: string; action: PaymentRejectionOrderAction } | null>(null);
  const rejectActionKey = rejectingPayment?.id ?? '';
  const rejectOrderAction: PaymentRejectionOrderAction = rejectOrderActionState?.key === rejectActionKey
    ? rejectOrderActionState.action
    : 'KEEP_OPEN';

  return (
    <>
      {selectedReceiptPayment && (
        <PaymentReviewDialog
          payment={selectedReceiptPayment}
          busy={verifyingOrderNum === selectedReceiptPayment.orderNumber}
          actionError={actionError}
          onClose={() => setSelectedReceiptPayment(null)}
          onRejectClick={() => {
            setRejectingPayment(selectedReceiptPayment);
            setRejectionReasonInput(PAYMENT_REJECTION_PRESETS[1].reason);
            setRejectOrderActionState({ key: selectedReceiptPayment.id, action: 'KEEP_OPEN' });
            setSelectedReceiptPayment(null);
          }}
          onVerify={() => handleVerifyPayment(selectedReceiptPayment)}
        />
      )}

      {rejectingPayment && (
        <PaymentRejectDialog
          payment={rejectingPayment}
          busy={verifyingOrderNum === rejectingPayment.orderNumber}
          reason={rejectionReasonInput}
          orderAction={rejectOrderAction}
          actionError={actionError}
          onReasonChange={setRejectionReasonInput}
          onOrderActionChange={(action) => setRejectOrderActionState({ key: rejectActionKey, action })}
          onClose={() => setRejectingPayment(null)}
          onSubmit={(action) => { void handleRejectPayment(action); }}
        />
      )}

      {selectedOrderDetails && (
        <OrderDetailsDialog
          order={selectedOrderDetails}
          canProcessReturns={canProcessReturns}
          updatingReturnOrderNumber={updatingReturnOrderNumber}
          actionError={actionError}
          onClose={() => setSelectedOrderDetails(null)}
          onReturnAction={handleOrderReturnAction}
        />
      )}
    </>
  );
}
