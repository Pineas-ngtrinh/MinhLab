'use client';
// Phần chỉnh sửa danh sách biến thể SKU, màu sắc, giá bán và trạng thái còn hàng.

import { INPUT, BUTTON, newVariant, PRODUCT_MEASUREMENTS, type ProductVariantDraft } from './product-form';

interface VariantEditorProps {
  variants: ProductVariantDraft[];
  disabled: boolean;
  onChange: (variants: ProductVariantDraft[]) => void;
}
export function VariantEditor({ variants, disabled, onChange }: VariantEditorProps) {
  const update = (index: number, patch: Partial<ProductVariantDraft>) =>
    onChange(variants.map((value, i) => (i === index ? { ...value, ...patch } : value)));
  function addVariant() {
    const names = new Set(variants.map((variant) => variant.name.trim().toLocaleLowerCase('vi-VN')));
    let next = variants.length + 1;
    while (names.has(`lựa chọn ${next}`)) next += 1;
    onChange([...variants, { ...newVariant(), name: `Lựa chọn ${next}` }]);
  }
  return (
    <fieldset disabled={disabled} className="space-y-4 border-t border-[#27313C] pt-6">
      <legend className="text-base font-semibold text-[#F4F1EA]">Biến thể và giá bán</legend>
      <p className="text-sm leading-6 text-[#A5ADB8]">
        Mỗi biến thể được cấp một mã riêng. Biến thể bỏ khỏi danh sách được ngừng bán; thông tin trong
        đơn cũ vẫn được giữ. Giá nhập theo đồng, ví dụ 399.000. Kích thước và trọng lượng chấp nhận dấu chấm hoặc dấu phẩy thập phân.
      </p>
      {variants.map((variant, index) => (
        <section
          key={variant.id ?? `new-${index}`}
          aria-label={`Biến thể ${index + 1}`}
          className="space-y-4 rounded-xl border border-[#27313C] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Biến thể {index + 1}</h3>
            <button
              type="button"
              className={BUTTON}
              disabled={variants.length === 1}
              onClick={() => onChange(variants.filter((_, i) => i !== index))}
            >
              Bỏ biến thể {index + 1}
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-sm">
              Tên lựa chọn *
              <input
                className={INPUT}
                value={variant.name}
                required
                maxLength={160}
                onChange={(event) => update(index, { name: event.target.value })}
              />
            </label>
            <label className="space-y-1 text-sm">
              Tên màu
              <input
                className={INPUT}
                value={variant.color}
                maxLength={60}
                onChange={(event) => update(index, { color: event.target.value })}
              />
            </label>
            <label className="space-y-1 text-sm">
              Mã màu *
              <input
                className={INPUT}
                value={variant.hex}
                required
                pattern="#[0-9a-fA-F]{6}"
                onChange={(event) => update(index, { hex: event.target.value })}
              />
            </label>
            <label className="space-y-1 text-sm">
              Giá bán (đ) *
              <input
                type="text"
                inputMode="decimal"
                className={INPUT}
                value={variant.price}
                required
                maxLength={24}
                placeholder="399.000"
                onChange={(event) => update(index, { price: event.target.value })}
              />
            </label>
            <label className="space-y-1 text-sm">
              Giá niêm yết (đ)
              <input
                type="text"
                inputMode="decimal"
                className={INPUT}
                value={variant.originalPrice}
                maxLength={24}
                onChange={(event) => update(index, { originalPrice: event.target.value })}
              />
            </label>
            <label className="space-y-1 text-sm">
              Tình trạng
              <select
                className={INPUT}
                value={variant.status}
                onChange={(event) =>
                  update(index, { status: event.target.value as ProductVariantDraft['status'] })
                }
              >
                <option value="ACTIVE">Đang bán</option>
                <option value="OUT_OF_STOCK">Tạm hết hàng</option>
                <option value="INACTIVE">Ngừng bán</option>
              </select>
            </label>
            {PRODUCT_MEASUREMENTS.map((field) => (
              <label key={field.key} className="space-y-1 text-sm">
                {field.label}
                <input
                  type="text"
                  inputMode="decimal"
                  className={INPUT}
                  maxLength={16}
                  value={variant[field.key]}
                  onChange={(event) => update(index, { [field.key]: event.target.value })}
                />
              </label>
            ))}
          </div>
        </section>
      ))}
      <button
        type="button"
        className={BUTTON}
        disabled={variants.length >= 30}
        onClick={addVariant}
      >
        Thêm biến thể
      </button>
    </fieldset>
  );
}
