// Nhóm ô địa chỉ giao hàng dùng chung cho các biểu mẫu.
'use client';

import type { DeliveryAddressInput } from '../../contracts/customer-addresses';
import { VietnamAddressSelects } from './VietnamAddressSelects';

// Điền sẵn địa chỉ nếu khách đã lưu trong tài khoản.
export function DeliveryAddressFields({ address }: { address?: DeliveryAddressInput | null }) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-semibold text-[#F4F1EA]">Địa chỉ giao hàng mặc định</legend>
      <VietnamAddressSelects
        provinceId="delivery-provinceName"
        wardId="delivery-wardName"
        defaultProvince={address?.provinceName}
        defaultWard={address?.wardName}
      />
      {/* Nhập số nhà và tên đường sau khi chọn tỉnh và phường. */}
      <label className="block space-y-1 text-xs text-[#A5ADB8] sm:col-span-2">
        <span>Địa chỉ chi tiết (số nhà, tên đường) *</span>
        <input
          name="addressLine"
          autoComplete="shipping address-line1"
          required
          minLength={6}
          maxLength={255}
          placeholder="Số nhà, tên đường, tòa nhà (vd: 123 Nguyễn Huệ)"
          defaultValue={address?.addressLine}
          className="block min-h-11 w-full rounded-lg border border-[#27313C] bg-[#0F141A] px-3 text-base text-[#F4F1EA] placeholder-[#737D89] focus:border-[#EB4037] focus:outline-none sm:text-sm"
        />
      </label>
    </fieldset>
  );
}
