// Bản tóm tắt để khách xem lại thông số và liên hệ xưởng.
'use client';

import type { ReactNode } from 'react';
import { Check, Copy, Mail, MessageCircle, Paperclip, X } from 'lucide-react';

import { ModalDialog } from '../common/ModalDialog';
import { formatVND } from '../../lib/format';
import type { usePrintRequest } from './usePrintRequest';
import { formatPrintDuration } from './print-request-settings';

interface PrintSummaryModalProps {
  model: ReturnType<typeof usePrintRequest>;
}

// Hiện một cặp tên và giá trị trong bản tóm tắt.
function SummaryField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 border-b border-[#27313C] py-3 last:border-b-0">
      <dt className="text-xs text-[#A5ADB8]">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-[#F4F1EA]">{value}</dd>
    </div>
  );
}

// Ghép thông tin liên hệ, cấu hình và giá ước tính trước khi gửi.
export function PrintSummaryModal({ model }: PrintSummaryModalProps) {
  const {
    showSummary,
    setShowSummary,
    selectedFile,
    fullName,
    phone,
    detectedDims,
    formatDimension,
    scaleValue,
    scaledDimensionsCm,
    material,
    color,
    layerHeight,
    infillPercent,
    quantity,
    purpose,
    technology,
    notes,
    referenceQuote,
    quantityEstimate,
    generateSummaryText,
    handleCopy,
    copied,
    copyError,
    zaloReady,
    handleSendZalo,
    handleSendEmail,
  } = model;

  // Chỉ dựng hộp thoại khi khách mở phần tóm tắt.
  if (!showSummary) return null;

  const originalDimensions = detectedDims
    ? `${formatDimension(detectedDims.x)} × ${formatDimension(detectedDims.y)} × ${formatDimension(detectedDims.z)} mm`
    : 'Chưa xác định';
  const scaledDimensions = scaledDimensionsCm
    ? `${formatDimension(scaledDimensionsCm.x)} × ${formatDimension(scaledDimensionsCm.y)} × ${formatDimension(scaledDimensionsCm.z)} cm`
    : 'Chưa xác định';

  return (
    <ModalDialog
      title="Gửi yêu cầu cho xưởng"
      onDismiss={() => setShowSummary(false)}
      className="items-center p-4 sm:p-6"
    >
      <div className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#27313C] bg-[#141A21] text-left text-[#F4F1EA] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#27313C] px-5 py-5 sm:px-7">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Kiểm tra yêu cầu trước khi gửi</h2>
            <p className="mt-1 text-sm leading-relaxed text-[#A5ADB8]">
              Đây là tóm tắt để kiểm tra. Phiếu chỉ được gửi khi bạn hoàn tất biểu mẫu chính thức trên website.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSummary(false)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#27313C] bg-[#0F141A] text-[#A5ADB8] hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
            aria-label="Đóng tóm tắt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
          <div className="flex gap-3 rounded-xl border border-[#27313C] bg-[#0B0F14] p-4">
            <Paperclip className="mt-0.5 h-4 w-4 shrink-0 text-[#C8A261]" aria-hidden="true" />
            <div className="min-w-0 text-sm leading-relaxed">
              <p className="font-medium text-[#F4F1EA]">File vẫn ở trên thiết bị của bạn</p>
              <p className="mt-1 text-[#A5ADB8]">
                Bấm “Sao chép nội dung” trước, rồi bấm “Mở Zalo”. Trong cuộc trò chuyện, hãy dán nội dung và tự đính kèm tệp STL{' '}
                <span className="break-all font-medium text-[#F4F1EA]">{selectedFile?.name ?? 'đã chọn'}</span> trước khi gửi. Tệp vẫn ở trên thiết bị nên không tự đính kèm.
              </p>
            </div>
          </div>

          {/* Cho khách kiểm tra thông tin liên hệ và tệp đã chọn. */}
          <section aria-labelledby="summary-contact-heading">
            <h3 id="summary-contact-heading" className="text-sm font-semibold">Thông tin liên hệ và file</h3>
            <dl className="mt-1 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              <SummaryField label="Người gửi" value={fullName || 'Chưa cung cấp'} />
              <SummaryField label="Điện thoại / Zalo" value={phone} />
              <SummaryField label="Tệp STL cần đính kèm" value={selectedFile ? `${selectedFile.name} · ${selectedFile.size}` : 'Chưa chọn tệp'} />
              <SummaryField label="Kích thước trong file (X × Y × Z)" value={originalDimensions} />
            </dl>
          </section>

          <section aria-labelledby="summary-print-heading" className="border-t border-[#27313C] pt-4">
            <h3 id="summary-print-heading" className="text-sm font-semibold">Thông số muốn in</h3>
            <dl className="mt-1 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              <SummaryField label="Kích thước sau chỉnh tỷ lệ" value={scaledDimensions} />
              <SummaryField label="Tỷ lệ" value={`${scaleValue}%`} />
              <SummaryField label="Công nghệ" value={technology === 'RESIN' ? 'Resin (SLA) · shop tư vấn' : 'FDM'} />
              <SummaryField label="Vật liệu" value={material} />
              <SummaryField label="Màu" value={color} />
              {technology === 'FDM' && <SummaryField label="Chiều cao lớp" value={layerHeight} />}
              {technology === 'FDM' && <SummaryField label="Mật độ ruột" value={`${infillPercent}%`} />}
              <SummaryField label="Số lượng" value={quantity} />
              <SummaryField label="Mục đích sử dụng" value={purpose} />
            </dl>
          </section>

          {(technology === 'RESIN' || referenceQuote?.status !== 'ready') && (
            <section className="border-t border-[#27313C] pt-4" aria-label="Cần shop tư vấn">
              <h3 className="text-sm font-semibold">{technology === 'RESIN' ? 'Resin cần shop báo giá trực tiếp' : 'Chưa có giá tự động cho file này'}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A5ADB8]">Bạn vẫn gửi phiếu chính thức được. Sau khi lưu, shop nhận thông báo và chủ động nhắn Zalo theo số người đặt để trao đổi file, khả năng in và giá.</p>
            </section>
          )}

          {/* Hiện giá khi đã có kết quả ước tính. */}
          {referenceQuote?.status === 'ready' && (
            <section aria-labelledby="summary-price-heading" className="border-t border-[#27313C] pt-4">
              <h3 id="summary-price-heading" className="text-sm font-semibold">Ước tính trên trang</h3>
              <dl className="mt-1 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                <SummaryField label="Một sản phẩm" value={formatVND(referenceQuote.referencePriceVnd)} />
                <SummaryField label="Nhựa ước tính / sản phẩm" value={`${referenceQuote.massG.toFixed(2)} g (gồm support/brim)`} />
                <SummaryField label="Thời gian in / sản phẩm" value={formatPrintDuration(referenceQuote.modelTimeHours)} />
                <SummaryField
                  label="Khoảng dự kiến"
                  value={`${formatVND(referenceQuote.lowPriceVnd)}–${formatVND(referenceQuote.highPriceVnd)}`}
                />
                {quantityEstimate && (
                  <SummaryField
                    label={`Tạm tính ${quantityEstimate.quantity} sản phẩm`}
                    value={`${formatVND(quantityEstimate.lowPriceVnd)}–${formatVND(quantityEstimate.highPriceVnd)}`}
                  />
                )}
              </dl>
              <p className="mt-2 text-xs leading-relaxed text-[#A5ADB8]">
                Đây là giá tham khảo cho phương án in FDM một màu. Nếu phối nhiều màu trên cùng sản phẩm, hãy nhờ xưởng tư vấn trực tiếp và báo giá riêng; xưởng xác nhận giá cuối sau khi kiểm tra file.
              </p>
            </section>
          )}

          {notes.trim() && (
            <section aria-labelledby="summary-notes-heading" className="border-t border-[#27313C] pt-4">
              <h3 id="summary-notes-heading" className="text-sm font-semibold">Ghi chú cho xưởng</h3>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#A5ADB8]">{notes}</p>
            </section>
          )}
        </div>

        <div className="space-y-3 border-t border-[#27313C] px-5 py-5 sm:px-7">
          <p className="text-xs leading-relaxed text-[#A5ADB8]">
            Mình xác nhận có quyền sử dụng tệp này. Việc gửi yêu cầu chưa phải là xác nhận đặt in.
          </p>
          <p className="text-sm leading-relaxed text-[#A5ADB8]">
                Muốn lưu file riêng và để shop nhận thông báo trên phiếu?{' '}
            <a
              href="#official-print-request"
              onClick={() => setShowSummary(false)}
              className="font-medium text-[#C8A261] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
            >
              Gửi phiếu chính thức trên website
            </a>{' '}
            để tải file riêng lên hệ thống sau khi đăng nhập.
          </p>
          {/* Hướng dẫn khách khi trình duyệt chưa sao chép được nội dung. */}
          {copyError && (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-[#FF8179]">{copyError}</p>
              <textarea
                readOnly
                value={generateSummaryText()}
                aria-label="Nội dung yêu cầu gửi cho xưởng để sao chép thủ công"
                onFocus={(event) => event.currentTarget.select()}
                onClick={(event) => event.currentTarget.select()}
                className="min-h-40 w-full resize-y rounded-lg border border-[#27313C] bg-[#0B0F14] p-3 text-sm leading-relaxed text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
              />
            </div>
          )}
          {zaloReady && !copyError && (
            <p role="status" className="text-sm text-[#C8A261]">
              Đã sao chép. Mở Zalo, dán nội dung và tự đính kèm file STL để gửi.
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_1fr_1fr]">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#27313C] bg-[#0F141A] px-4 text-sm font-medium text-[#F4F1EA] transition-colors hover:bg-[#1A222C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
            >
              {copied ? <Check className="h-4 w-4 text-[#6F9576]" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Đã sao chép' : 'Sao chép nội dung'}</span>
            </button>
            <button
              type="button"
              onClick={handleSendZalo}
              disabled={!zaloReady && !copyError}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#EB4037] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#FF5147] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{zaloReady ? 'Mở Zalo để dán và gửi' : copyError ? 'Mở Zalo sau khi sao chép thủ công' : 'Sao chép trước để mở Zalo'}</span>
            </button>
            <button
              type="button"
              onClick={handleSendEmail}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#27313C] bg-[#0F141A] px-4 text-sm font-medium text-[#F4F1EA] transition-colors hover:bg-[#1A222C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
            >
              <Mail className="h-4 w-4 text-[#A5ADB8]" />
              <span>Soạn email</span>
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
