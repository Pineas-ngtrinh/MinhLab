// Thông tin chuyển khoản trên trang theo dõi đơn.
'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { PaymentSummaryData } from '../../contracts/orders';
import { formatVND } from '../../lib/format';

// Dùng tài khoản nhận và số tiền gắn với đơn hàng.
export function OrderPaymentInstructions({ orderNumber, payment }: { orderNumber: string; payment: PaymentSummaryData }) {
  // Lưu thông báo sao chép và trạng thái tải ảnh QR.
  const [notice, setNotice] = useState('');
  const [qrFailed, setQrFailed] = useState(false);
  const bank = payment.receivingBank;
  // Nhắc khách liên hệ xưởng nếu đơn cũ thiếu tài khoản nhận.
  if (!bank) return <p role="status" className="text-sm text-[#C8A261]">Đơn cũ chưa có tài khoản nhận được xác nhận. Liên hệ MinhLab trước khi chuyển tiền; giữ nguyên mã đơn để đối soát.</p>;
  const qr = `https://img.vietqr.io/image/${bank.bin}-${bank.accountNumber}-compact2.png?${new URLSearchParams({ amount: String(payment.amount), addInfo: orderNumber, accountName: bank.accountName })}`;
  // Sao chép thông tin và báo kết quả cho khách.
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setNotice('Đã sao chép.'); }
    catch { setNotice('Chưa sao chép được. Hãy chọn nội dung và sao chép trực tiếp.'); }
  }
  return <section aria-label="Hướng dẫn chuyển khoản" className="space-y-4 border-t border-white/[0.08] pt-5">
    <h2 className="text-sm font-semibold text-[#F4F1EA]">Thanh toán đơn {orderNumber}</h2>
    <div className="grid gap-5 sm:grid-cols-[200px_minmax(0,1fr)]">
      {/* Khi ảnh QR lỗi, khách vẫn đọc được thông tin chuyển khoản. */}
      {qrFailed ? <p role="status" className="text-sm text-[#A5ADB8]">Chưa tải được QR. Bạn vẫn có thể chuyển khoản theo thông tin bên cạnh.</p>
        : <Image src={qr} alt={`VietQR đơn ${orderNumber}`} width={200} height={200} unoptimized onError={() => setQrFailed(true)} className="rounded-lg bg-white" />}
      <dl className="min-w-0 space-y-3 text-sm text-[#F4F1EA]">
        {[
          ['Ngân hàng', bank.name], ['Người nhận', bank.accountName],
          ['Số tài khoản', bank.accountNumber], ['Số tiền', formatVND(payment.amount)], ['Nội dung chuyển khoản', orderNumber],
        ].map(([label, value]) => <div key={label}>
          <dt className="text-xs text-[#A5ADB8]">{label}</dt>
          <dd className="flex items-center justify-between gap-2"><span className="break-all">{value}</span>
            {(label === 'Số tài khoản' || label === 'Nội dung chuyển khoản') && <button type="button" onClick={() => void copy(value)} aria-label={`Sao chép ${label.toLowerCase()}`} className="min-h-11 shrink-0 rounded px-2 text-[#C8A261] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]">Sao chép</button>}
          </dd>
        </div>)}
      </dl>
    </div>
    <p className="text-xs leading-6 text-[#A5ADB8]">Chuyển đúng số tiền và giữ nguyên nội dung trên. Sau khi chuyển, gửi khai báo bên dưới để MinhLab kiểm tra ngân hàng. Nếu đã chuyển tiền, không chuyển lại.</p>
    <p role="status" aria-live="polite" className="text-xs text-[#C8A261]">{notice}</p>
  </section>;
}
