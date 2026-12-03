// Dữ liệu thanh toán dùng chung giữa trình duyệt và máy chủ.
export interface BankDestination {
  bin: string;
  name: string;
  accountNumber: string;
  accountName: string;
}
export interface PaymentAvailability {
  vietQr: boolean;
}

// Lưu đúng lần khai báo mà quản trị viên đã mở để đối soát.
export interface PaymentReviewSnapshot {
  paymentId: string;
  reference: string | null;
  transferredAt: string | null;
}
