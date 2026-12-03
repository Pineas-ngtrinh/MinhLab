'use client';
import { shippingPromotionPeriod } from '../../domain/orders/shipping-promotion';
// Biểu mẫu đặt hàng trong giỏ hoặc mua ngay.

import Link from 'next/link';
import Image from '../common/ProductImage';
import { QuantityControl } from '../common/QuantityControl';
import { formatVND } from '../../lib/format';
import { SITE_CONFIG } from '../../config/site.config';
import { CHECKOUT_CONTACT_FIELDS, type CheckoutContactField } from '../../lib/checkout-validation';
import { VietnamAddressSelects } from '../common/VietnamAddressSelects';

import { ShieldCheck, ArrowRight, Lock } from 'lucide-react';
import type { useCheckout } from './useCheckout';

interface CheckoutOrderFormProps {
  checkout: ReturnType<typeof useCheckout>;
}

// Ghép các ô liên hệ, thông tin giao hàng và tổng tiền của đơn.
export function CheckoutOrderForm({ checkout }: CheckoutOrderFormProps) {
  const {
    handleClose,
    isAuthenticated,
    isAuthReady,
    currentStep,
    handleCreateOrder,
    fieldErrors,
    showContactSummary,
    handleFieldBlur,
    checkoutItems,
    handleQuantityChange,
    isCustomPrintItem,
    fullName,
    email,
    phone,
    recipientIsCustomer,
    setRecipientIsCustomer,
    recipientName,
    recipientPhone,
    note,
    setNote,
    address,
    wardName,
    provinceName,
    setContactField,
    isUsingRecentAddress,
    savedAddresses,
    selectedAddressId,
    selectSavedAddress,
    saveAddress,
    isSavingAddress,
    addressBookMessage,
    addressBookError,
    hasCustomPrint,
    subtotal,
    shippingFee,
    shippingPromotion,
    shippingPromotionActive,
    shippingPromotionError,
    totalAmount,
    isSubmitting,
  } = checkout;
  // Đổi màu viền theo lỗi của từng ô.
  const inputClass = (field: CheckoutContactField) => `w-full rounded-lg border bg-[#0F141A] px-3.5 py-2.5 text-base text-[#F4F1EA] placeholder-[#8F99A6] focus:outline-none focus:ring-1 sm:text-sm ${fieldErrors[field]
    ? 'border-[#EB4037] focus:border-[#EB4037] focus:ring-[#EB4037]'
    : 'border-[#27313C] focus:border-[#C8A261] focus:ring-[#C8A261]'}`;
  const errorClass = 'text-xs leading-relaxed text-[#FFAAA3]';
  return (<>
{currentStep === 'FORM' && (
            <form noValidate onSubmit={handleCreateOrder} className="space-y-6">
              {/* Tóm tắt sản phẩm đặt mua */}
              <div className="space-y-3">
                <h4 className="text-xs font-mono font-semibold text-[#8492BD] uppercase tracking-wider">
                  Sản phẩm đặt mua ({checkoutItems.length})
                </h4>
                <div className="max-h-64 divide-y divide-[#27313C] overflow-y-auto pr-1">
                  {/* Duyệt từng món để khách kiểm tra số lượng trước khi đặt. */}
                  {checkoutItems.map((item) => (
                    <div key={`${item.product.id}-${item.variantId ?? item.selectedColor ?? ''}`} className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 gap-y-2 py-3 first:pt-0">
                      <div className="relative w-11 h-11 rounded-lg bg-[#090D12] border border-[#27313C] overflow-hidden shrink-0 flex items-center justify-center">
                        <Image
                          src={item.product.image}
                          alt={item.product.title}
                          fill
                          sizes="44px"
                          className="object-contain p-0.5"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-[#F4F1EA] truncate">
                          {item.product.title}
                        </p>
                        <p className="text-[11px] text-[#737D89] font-mono">
                          {item.selectedColor ? `Màu: ${item.selectedColor}` : 'Mặc định'}
                          {isCustomPrintItem(item) && (
                            <span className="ml-2 text-[#D48955] font-semibold">[In theo file]</span>
                          )}
                        </p>
                      </div>
                      <div className="col-span-2 flex flex-wrap items-center justify-between gap-3">
                        <QuantityControl value={item.quantity} onChange={quantity => handleQuantityChange(item, quantity)}
                          label={item.product.title} disabled={isSubmitting} />
                        <span className="font-mono text-sm font-semibold tabular-nums text-[#F4F1EA]">{formatVND(item.product.price * item.quantity)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Kiểm tra đăng nhập: khách vãng lai chỉ được xem và lưu giỏ tạm, không đặt đơn */}
              {!isAuthReady ? (
                <p role="status">Đang kiểm tra tài khoản…</p>
              ) : !isAuthenticated ? (
                <div className="rounded-xl border border-[#C8A261]/35 bg-[#0F141A] p-5 space-y-4 text-left">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#C8A261]/30 bg-[#C8A261]/10 text-[#C8A261]">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold text-[#F4F1EA]">Đăng nhập để tiến hành đặt hàng</h4>
                      <p className="text-xs leading-relaxed text-[#A5ADB8]">
                        Khách vãng lai có thể xem sản phẩm, trải nghiệm phòng lab 3D, xem trước tệp STL và lưu tạm giỏ hàng. Vui lòng đăng nhập hoặc đăng ký tài khoản khách hàng để đặt đơn và theo dõi thanh toán VietQR.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 pt-1">
                    <Link
                      href="/dang-nhap"
                      onClick={handleClose}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#EB4037] hover:bg-[#FF5147] px-5 py-3 text-sm font-medium text-white transition-colors"
                    >
                      <span>Đăng nhập tài khoản</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href="/dang-ky"
                      onClick={handleClose}
                      className="flex-1 inline-flex items-center justify-center rounded-lg border border-[#35414E] hover:border-[#C8A261] px-5 py-3 text-sm font-medium text-[#F4F1EA] hover:text-[#C8A261] transition-colors"
                    >
                      Đăng ký tài khoản mới
                    </Link>
                  </div>
                </div>
              ) : !checkout.customerId ? (
                <p role="status">Bạn đang dùng tài khoản nhân sự. Hãy đăng nhập bằng tài khoản khách hàng để đặt đơn.</p>
              ) : (
              <>
              {/* Thông tin nhận hàng */}
              <div className="space-y-3 pt-4 border-t border-[#27313C]">
                <h4 className="text-xs font-mono font-semibold text-[#8492BD] uppercase tracking-wider">
                  Thông tin người đặt
                </h4>

                {showContactSummary && (
                  <div role="alert" aria-labelledby="checkout-validation-title"
                    className="rounded-lg border border-[#EB4037]/40 bg-[#EB4037]/[0.06] p-3.5 text-xs leading-relaxed text-[#FFC6C2] focus:outline-none focus:ring-2 focus:ring-[#C8A261]">
                    <p id="checkout-validation-title" className="font-semibold">{SITE_CONFIG.checkout.validation.summaryTitle}</p>
                    <ul className="mt-2 space-y-1.5">
                      {CHECKOUT_CONTACT_FIELDS.map(field => fieldErrors[field] && (
                        <li key={field}>
                          <a href={`#checkout-${field}`} onClick={event => {
                            event.preventDefault();
                            document.getElementById(`checkout-${field}`)?.focus();
                          }} className="rounded-sm underline underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]">
                            {fieldErrors[field]}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label htmlFor="checkout-fullName" className="text-xs text-[#A5ADB8] block">Họ và tên người đặt *</label>
                    <input id="checkout-fullName" name="fullName" autoComplete="name" maxLength={120}
                      type="text"
                      required
                      placeholder="Nguyễn Văn A"
                      value={fullName}
                      onChange={(e) => setContactField('fullName', e.target.value)}
                      onBlur={() => handleFieldBlur('fullName')}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      aria-describedby={fieldErrors.fullName ? 'checkout-fullName-error' : undefined}
                      className={inputClass('fullName')}
                    />
                    {fieldErrors.fullName && <p id="checkout-fullName-error" role={showContactSummary ? undefined : 'status'} className={errorClass}>{fieldErrors.fullName}</p>}
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="checkout-email" className="text-xs text-[#A5ADB8] block">Email nhận thông tin đơn hàng *</label>
                    <input id="checkout-email" name="email" autoComplete="email" maxLength={255}
                      type="email"
                      required
                      placeholder="email@example.com"
                      value={email}
                      onChange={(e) => setContactField('email', e.target.value)}
                      onBlur={() => handleFieldBlur('email')}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'checkout-email-error' : undefined}
                      className={inputClass('email')}
                    />
                    {fieldErrors.email && <p id="checkout-email-error" role={showContactSummary ? undefined : 'status'} className={errorClass}>{fieldErrors.email}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label htmlFor="checkout-phone" className="text-xs text-[#A5ADB8] block">Số điện thoại người đặt *</label>
                    <input id="checkout-phone" name="phone" autoComplete="tel" maxLength={20}
                      type="tel"
                      required
                      placeholder="09xx xxx xxx"
                      value={phone}
                      onChange={(e) => setContactField('phone', e.target.value)}
                      onBlur={() => handleFieldBlur('phone')}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'checkout-phone-error' : undefined}
                      className={`${inputClass('phone')} font-mono`}
                    />
                    {fieldErrors.phone && <p id="checkout-phone-error" role={showContactSummary ? undefined : 'status'} className={errorClass}>{fieldErrors.phone}</p>}
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="checkout-note" className="block text-sm text-[#F4F1EA]">Ghi chú cho xưởng <span className="font-normal text-[#A5ADB8]">(tùy chọn)</span></label>
                    <textarea id="checkout-note" name="note" rows={3} maxLength={2000}
                      placeholder="Ví dụ: Mẫu White B-Daman màu trắng ngà, bề mặt mờ. Gọi trước khi giao."
                      aria-describedby="checkout-note-help"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="w-full resize-y rounded-lg border border-[#27313C] bg-[#0F141A] px-3.5 py-2.5 text-base text-[#F4F1EA] placeholder-[#737D89] focus:border-[#EB4037] focus:outline-none sm:text-sm"
                    />
                    <p id="checkout-note-help" className="text-xs leading-relaxed text-[#A5ADB8]">Với yêu cầu khác phiên bản đã chọn, MinhLab sẽ liên hệ để xác nhận.</p>
                  </div>
                </div>

                {/* Cho phép điền người nhận khác với người đặt. */}
                <fieldset className="space-y-2 border-t border-[#27313C] pt-4">
                  <legend className="text-xs font-mono font-semibold uppercase tracking-wider text-[#8492BD]">Người nhận hàng</legend>
                  <div className="flex flex-wrap gap-4 text-sm text-[#D7D9DC]">
                    <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="recipient-mode" checked={recipientIsCustomer} onChange={() => setRecipientIsCustomer(true)} />Tôi là người nhận</label>
                    <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="recipient-mode" checked={!recipientIsCustomer} onChange={() => setRecipientIsCustomer(false)} />Gửi cho người khác</label>
                  </div>
                  {!recipientIsCustomer && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="checkout-recipientName" className="block text-xs text-[#A5ADB8]">Họ tên người nhận *</label>
                      <input id="checkout-recipientName" autoComplete="shipping name" maxLength={120} value={recipientName} onChange={e => setContactField('recipientName', e.target.value)} onBlur={() => handleFieldBlur('recipientName')} aria-invalid={Boolean(fieldErrors.recipientName)} aria-describedby={fieldErrors.recipientName ? 'checkout-recipientName-error' : undefined} className={inputClass('recipientName')} />
                      {fieldErrors.recipientName && <p id="checkout-recipientName-error" role="status" className={errorClass}>{fieldErrors.recipientName}</p>}
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="checkout-recipientPhone" className="block text-xs text-[#A5ADB8]">Số điện thoại người nhận *</label>
                      <input id="checkout-recipientPhone" autoComplete="shipping tel" type="tel" maxLength={20} value={recipientPhone} onChange={e => setContactField('recipientPhone', e.target.value)} onBlur={() => handleFieldBlur('recipientPhone')} aria-invalid={Boolean(fieldErrors.recipientPhone)} aria-describedby={fieldErrors.recipientPhone ? 'checkout-recipientPhone-error' : undefined} className={`${inputClass('recipientPhone')} font-mono`} />
                      {fieldErrors.recipientPhone && <p id="checkout-recipientPhone-error" role="status" className={errorClass}>{fieldErrors.recipientPhone}</p>}
                    </div>
                  </div>}
                </fieldset>

                {savedAddresses.length > 0 && (
                  <div className="space-y-1 text-xs">
                    <label htmlFor="checkout-saved-address" className="block text-xs text-[#A5ADB8]">Địa chỉ đã lưu</label>
                    <select id="checkout-saved-address" value={selectedAddressId} onChange={e => selectSavedAddress(e.target.value)} className={`${inputClass('address')} [color-scheme:dark]`}>
                      <option value="">Nhập địa chỉ khác</option>
                      {savedAddresses.map(entry => <option key={entry.id} value={entry.id}>{entry.label || entry.recipientName} · {entry.wardName}, {entry.provinceName}</option>)}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <VietnamAddressSelects
                    provinceId="checkout-provinceName"
                    wardId="checkout-wardName"
                    provinceValue={provinceName}
                    wardValue={wardName}
                    onProvinceChange={value => setContactField('provinceName', value)}
                    onWardChange={value => setContactField('wardName', value)}
                    onProvinceBlur={() => handleFieldBlur('provinceName')}
                    onWardBlur={() => handleFieldBlur('wardName')}
                    provinceError={fieldErrors.provinceName}
                    wardError={fieldErrors.wardName}
                    provinceClassName={inputClass('provinceName')}
                    wardClassName={inputClass('wardName')}
                    errorClassName={errorClass}
                    errorRole={showContactSummary ? null : 'status'}
                  />
                </div>

                <div className="space-y-1 text-xs">
                  <label htmlFor="checkout-address" className="text-xs text-[#A5ADB8] block">Địa chỉ chi tiết nhận hàng (số nhà, tên đường) *</label>
                  <input id="checkout-address" name="address" autoComplete="street-address" maxLength={255}
                    type="text"
                    required
                    placeholder="Số nhà, tên đường, tòa nhà (vd: 123 Nguyễn Huệ)"
                    value={address}
                    onChange={(e) => setContactField('address', e.target.value)}
                    onBlur={() => handleFieldBlur('address')}
                    aria-invalid={Boolean(fieldErrors.address)}
                    aria-describedby={fieldErrors.address ? 'checkout-address-error' : isUsingRecentAddress ? 'checkout-address-source' : undefined}
                    className={inputClass('address')}
                  />
                  {fieldErrors.address ? (
                    <p id="checkout-address-error" role={showContactSummary ? undefined : 'status'} className={errorClass}>{fieldErrors.address}</p>
                  ) : isUsingRecentAddress && (
                    <p id="checkout-address-source" className="text-xs text-[#A5ADB8]">Địa chỉ từ đơn gần nhất.</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => void saveAddress()} disabled={isSavingAddress || !checkout.customerId} className="text-xs text-[#C8A261] underline underline-offset-4 disabled:opacity-40">
                    {isSavingAddress ? 'Đang lưu địa chỉ…' : 'Lưu địa chỉ vào tài khoản'}
                  </button>
                  {!checkout.customerId && <span className="text-xs text-[#737D89]">Đăng nhập để dùng sổ địa chỉ.</span>}
                  {addressBookMessage && <span role="status" className="text-xs text-[#A9C7A8]">{addressBookMessage}</span>}
                  {addressBookError && <span role="alert" className="text-xs text-[#FFAAA3]">{addressBookError}</span>}
                </div>
              </div>

              {/* Phương thức thanh toán */}
              <div className="space-y-2 pt-4 border-t border-[#27313C]">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-mono font-semibold text-[#8492BD] uppercase tracking-wider">
                    Phương thức thanh toán
                  </h4>
                  {hasCustomPrint && (
                    <span className="text-[11px] font-mono text-[#D48955] bg-[#D48955]/10 px-2 py-0.5 rounded border border-[#D48955]/30">
                      Có sản phẩm in theo file: Yêu cầu trả trước
                    </span>
                  )}
                </div>

                {!checkout.vietQrAvailable && <p role="status" className="text-xs leading-6 text-[#FFAAA3]">{checkout.loadingPaymentOptions ? 'Đang kiểm tra cấu hình QR…' : 'Thanh toán QR chưa sẵn sàng. Vui lòng liên hệ MinhLab trước khi đặt hàng.'}</p>}
                <div className="rounded-lg border border-[#EB4037]/50 bg-[#EB4037]/[0.07] p-3 text-xs flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#6F9576] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#F4F1EA]">Chuyển khoản QR cá nhân</p>
                      <p className="mt-0.5 text-[11px] leading-5 text-[#A5ADB8]">Quét mã VietQR bằng ứng dụng ngân hàng. Đơn được xác nhận sau khi nhân viên đối soát giao dịch.</p>
                    </div>
                </div>
              </div>

              </>
              )}

              {/* Thông báo chương trình miễn phí vận chuyển hoặc trạng thái dự phòng khi tải lỗi */}
              {shippingPromotionActive && shippingPromotion && (
                <div role="status" className="rounded-lg border border-[#C8A261]/35 bg-[#C8A261]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[#E2C18B]">
                  {shippingPromotionPeriod(shippingPromotion)} (giờ Việt Nam).
                </div>
              )}
              {shippingPromotionError && (
                <p role="status" className="rounded-lg border border-[#27313C] bg-[#0F141A] px-3.5 py-2.5 text-xs leading-relaxed text-[#A5ADB8]">
                  {shippingPromotionError}
                </p>
              )}

              {/* Tổng tiền và nút tạo đơn luôn hiển thị để khách kiểm tra giỏ. */}
              <div className="pt-4 border-t border-[#27313C] space-y-3">
                <div className="space-y-1 text-xs text-[#A5ADB8]">
                  <div className="flex justify-between">
                    <span>Tạm tính:</span>
                    <span className="font-mono text-[#F4F1EA]">{formatVND(subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Phí vận chuyển:</span>
                    <span className={`font-mono ${shippingFee === 0 ? 'text-[#6F9576] font-medium' : 'text-[#F4F1EA]'}`}>
                      {shippingFee === 0 ? 'Miễn phí' : formatVND(shippingFee)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-[#27313C]/60">
                <div className="text-left w-full sm:w-auto">
                  <div className="flex items-center gap-2 text-xs text-[#737D89]">
                    <span>Tổng thanh toán:</span>
                    {shippingFee === 0 && (
                      <span className="text-[10px] font-mono text-[#6F9576] bg-[#6F9576]/10 px-1.5 py-0.5 rounded border border-[#6F9576]/30">
                        FREESHIP
                      </span>
                    )}
                  </div>
                  <span className="text-xl font-mono font-bold text-[#EB4037]">
                    {formatVND(totalAmount)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || checkout.loadingPaymentOptions || !checkout.vietQrAvailable || !isAuthReady || !checkout.customerId}
                  className="w-full sm:w-auto py-3 px-7 rounded-lg bg-[#EB4037] hover:bg-[#FF5147] text-white font-medium text-sm shadow-subtle transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <span>{isSubmitting ? 'Đang tạo đơn...' : 'Tạo đơn và lấy mã QR'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                </div>
              </div>
            </form>
          )}
  </>);
}
