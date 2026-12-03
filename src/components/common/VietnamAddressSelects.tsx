// Chọn địa chỉ hai cấp hoặc nhập phường/xã khi chưa tải được danh sách.
'use client';

import { useState } from 'react';
import { useVietnamAddresses } from '../../hooks/useVietnamAddresses';

const DEFAULT_CONTROL_CLASS =
  'block min-h-11 w-full rounded-lg border border-[#27313C] bg-[#0F141A] px-3 text-base text-[#F4F1EA] [color-scheme:dark] placeholder-[#737D89] focus:border-[#EB4037] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm';

const DEFAULT_LABEL_CLASS = 'block text-xs text-[#A5ADB8]';
const DEFAULT_ERROR_CLASS = 'text-xs leading-relaxed text-[#FFAAA3]';

export interface VietnamAddressSelectsProps {
  provinceValue?: string;
  wardValue?: string;
  onProvinceChange?: (province: string) => void;
  onWardChange?: (ward: string) => void;
  defaultProvince?: string;
  defaultWard?: string;
  provinceId?: string;
  wardId?: string;
  provinceLabel?: string;
  wardLabel?: string;
  labelClassName?: string;
  provinceClassName?: string;
  wardClassName?: string;
  provinceError?: string;
  wardError?: string;
  errorClassName?: string;
  errorRole?: 'status' | 'alert' | null;
  onProvinceBlur?: () => void;
  onWardBlur?: () => void;
  required?: boolean;
}

/** Bộ chọn địa chỉ Việt Nam 2 cấp (Tỉnh/thành phố -> Phường/xã) từ dữ liệu tĩnh cục bộ; tự giữ giá trị cũ đã lưu nếu có. */
export function VietnamAddressSelects({
  provinceValue,
  wardValue,
  onProvinceChange,
  onWardChange,
  defaultProvince,
  defaultWard,
  provinceId,
  wardId,
  provinceLabel = 'Tỉnh/thành phố *',
  wardLabel = 'Phường/xã *',
  labelClassName = DEFAULT_LABEL_CLASS,
  provinceClassName = DEFAULT_CONTROL_CLASS,
  wardClassName = DEFAULT_CONTROL_CLASS,
  provinceError,
  wardError,
  errorClassName = DEFAULT_ERROR_CLASS,
  errorRole = 'status',
  onProvinceBlur,
  onWardBlur,
  required = true,
}: VietnamAddressSelectsProps) {
  // Tải danh sách 34 tỉnh/thành và 3.321 phường/xã từ tệp tĩnh cục bộ
  const { provinces, loading, loadFailed, retrying, retry, resolveProvince, getWards } = useVietnamAddresses();
  const isControlled = provinceValue !== undefined || onProvinceChange !== undefined;

  // Lưu biến tỉnh và phường/xã đang chọn (dùng khi form đọc bằng FormData)
  const [internalProvince, setInternalProvince] = useState(() => resolveProvince(defaultProvince ?? ''));
  const [internalWard, setInternalWard] = useState(() => (defaultWard ?? '').trim());

  // Xác định giá trị hiện tại và lọc danh sách phường/xã theo tỉnh đã chọn
  const rawProvince = isControlled ? (provinceValue ?? '') : internalProvince;
  const rawWard = isControlled ? (wardValue ?? '') : internalWard;

  const resolvedProvince = resolveProvince(rawProvince);
  const isKnownProvince = resolvedProvince !== '' && provinces.includes(resolvedProvince);
  const selectedProvince = isKnownProvince ? resolvedProvince : rawProvince.trim();
  const hasLegacyProvince = selectedProvince !== '' && !isKnownProvince;

  const wards = selectedProvince ? getWards(selectedProvince) : [];
  const trimmedWard = rawWard.trim();
  const hasLegacyWard = trimmedWard !== '' && wards.length > 0 && !wards.includes(trimmedWard);
  // Chỉ quay về ô tự nhập nếu không tải được tệp JSON hoặc là tỉnh cũ trước sáp nhập
  const useTextFallbackForWard = selectedProvince !== '' && (loadFailed || retrying || (!loading && wards.length === 0));

  // Khi đổi tỉnh/thành phố: tự xóa phường/xã cũ nếu không thuộc tỉnh mới
  const handleProvinceChange = (nextProvince: string) => {
    const nextWards = nextProvince ? getWards(nextProvince) : [];
    const shouldClearWard = !nextProvince || (trimmedWard !== '' && !nextWards.includes(trimmedWard));
    if (isControlled) {
      onProvinceChange?.(nextProvince);
      if (shouldClearWard) onWardChange?.('');
    } else {
      setInternalProvince(nextProvince);
      if (shouldClearWard) setInternalWard('');
    }
  };

  const handleWardChange = (nextWard: string) => {
    if (isControlled) onWardChange?.(nextWard);
    else setInternalWard(nextWard);
  };

  const provinceControlClass = `${provinceClassName} [color-scheme:dark] disabled:cursor-not-allowed disabled:opacity-60`;
  const wardControlClass = `${wardClassName} [color-scheme:dark] disabled:cursor-not-allowed disabled:opacity-60`;
  const provinceErrorId = provinceId ? `${provinceId}-error` : undefined;
  const wardErrorId = wardId ? `${wardId}-error` : undefined;

  return (
    <>
      <div className="min-w-0 space-y-1">
        <label htmlFor={provinceId} className={labelClassName}>
          {provinceLabel}
        </label>
        <select
          id={provinceId}
          name="provinceName"
          autoComplete="shipping address-level1"
          required={required}
          value={selectedProvince}
          onChange={(event) => handleProvinceChange(event.target.value)}
          onBlur={onProvinceBlur}
          aria-invalid={Boolean(provinceError) || undefined}
          aria-describedby={provinceError && provinceErrorId ? provinceErrorId : undefined}
          className={provinceControlClass}
        >
          <option value="">-- Chọn tỉnh/thành phố --</option>
          {hasLegacyProvince && (
            <option value={selectedProvince}>{selectedProvince} (địa chỉ đã lưu)</option>
          )}
          {provinces.map((province) => (
            <option key={province} value={province}>
              {province}
            </option>
          ))}
        </select>
        {provinceError && (
          <p id={provinceErrorId} role={errorRole ?? undefined} className={errorClassName}>
            {provinceError}
          </p>
        )}
      </div>

      <div className="min-w-0 space-y-1">
        <label htmlFor={wardId} className={labelClassName}>
          {wardLabel}
        </label>
        {useTextFallbackForWard ? (
          <input
            id={wardId}
            name="wardName"
            autoComplete="shipping address-level2"
            required={required}
            minLength={2}
            maxLength={120}
            placeholder="Nhập phường/xã (vd: Phường Bến Thành)"
            value={rawWard}
            onChange={(event) => handleWardChange(event.target.value)}
            onBlur={onWardBlur}
            aria-invalid={Boolean(wardError) || undefined}
            aria-describedby={wardError && wardErrorId ? wardErrorId : undefined}
            className={wardControlClass}
          />
        ) : (
          <select
            id={wardId}
            name="wardName"
            autoComplete="shipping address-level2"
            required={required}
            disabled={!selectedProvince}
            value={trimmedWard}
            onChange={(event) => handleWardChange(event.target.value)}
            onBlur={onWardBlur}
            aria-invalid={Boolean(wardError) || undefined}
            aria-describedby={wardError && wardErrorId ? wardErrorId : undefined}
            className={wardControlClass}
          >
            <option value="">
              {!selectedProvince
                ? '-- Chọn tỉnh/thành phố trước --'
                : loading
                  ? 'Đang tải danh sách phường/xã…'
                  : '-- Chọn phường/xã --'}
            </option>
            {loading && trimmedWard && (
              <option value={trimmedWard}>{trimmedWard}</option>
            )}
            {hasLegacyWard && (
              <option value={trimmedWard}>{trimmedWard} (địa chỉ đã lưu)</option>
            )}
            {wards.map((ward) => (
              <option key={ward} value={ward}>
                {ward}
              </option>
            ))}
          </select>
        )}
        {/* Giữ ô nhập tay để khách có thể tiếp tục trong lúc tải lại. */}
        {loadFailed && (
          <button type="button" onClick={retry}
            className="min-h-11 rounded px-2 text-sm text-[#C8A261] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]">
            Thử tải lại danh sách phường/xã
          </button>
        )}
        {retrying && <p role="status" className="text-xs text-[#A5ADB8]">Đang tải lại danh sách phường/xã…</p>}
        {wardError && (
          <p id={wardErrorId} role={errorRole ?? undefined} className={errorClassName}>
            {wardError}
          </p>
        )}
      </div>
    </>
  );
}
