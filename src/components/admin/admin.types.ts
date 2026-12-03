// Các kiểu dữ liệu dùng trên màn hình quản trị.
import type { OrderFeedbackData, ShipmentData } from '../../contracts/orders';

export type AdminTab = 'OVERVIEW' | 'PAYMENTS' | 'ORDERS' | 'FILE_REVIEW' | 'PRINTERS' | 'MY_TASKS';

export interface PaymentItem {
  id: string;
  paymentNumber: string;
  orderNumber: string;
  orderStatus: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  amount: number;
  paymentMethod: string;
  paymentPurpose: string;
  transactionReference: string | null;
  bankName: string;
  senderAccountName: string;
  transferredAt?: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'REFUNDED';
  verifiedBy?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  attachments: string[];
  createdAt: string;
}

export interface OrderItemAdmin {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingRecipientName: string;
  shippingRecipientPhone: string;
  shippingAddress: string;
  shippingWardName?: string;
  shippingProvinceName: string;
  orderStatus: string;
  paymentStatus: string;
  paymentTiming: string;
  grandTotal: number;
  placedAt: string;
  itemsCount: number;
  customerNote?: string;
  feedback?: OrderFeedbackData;
  workshopManaged?: boolean;
  shipment?: ShipmentData;
  activeWorkshopJob?: boolean;
  cancellationRefund?: { amount: number; transactionReference: string; reason: string };
  payment?: { amount: number; verificationStatus: string; transferredAt?: string } | null;
  items?: {
    itemName: string;
    quantity: number;
    unitPrice: number;
    itemType: string;
    material?: string;
  }[];
  returnRequest?: {
    status: 'REQUESTED' | 'RETURN_RECEIVED' | 'REFUNDED';
    reason: string;
    requestedAt: string;
    receivedAt?: string;
    refundedAt?: string;
    refundedAmount?: number;
    transactionReference?: string;
  } | null;
}

export type OrderReturnAction =
  | { action: 'RECEIVE' }
  | { action: 'REFUND'; amount: number; transactionReference: string }
  | { action: 'CANCEL_AND_REFUND'; amount: number; transactionReference: string; reason: string };
