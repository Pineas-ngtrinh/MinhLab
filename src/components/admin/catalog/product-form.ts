// Hàm chuyển đổi và kiểm tra dữ liệu giữa form quản trị sản phẩm và payload API.
import type { ProductInput, ProductVariantInput } from '../../../contracts/catalog-admin';
import { parseProductInput } from '../../../lib/catalog-validation';
import { MAX_UNIT_PRICE } from '../../../domain/orders/checkout-pricing';

export const PRODUCT_MEASUREMENTS = [
  { key: 'lengthMm', label: 'Chiều dài (mm)' },
  { key: 'widthMm', label: 'Chiều rộng (mm)' },
  { key: 'heightMm', label: 'Chiều cao (mm)' },
  { key: 'weightGrams', label: 'Trọng lượng (g)' },
] as const;
type NumericVariantField = 'price' | 'originalPrice' | (typeof PRODUCT_MEASUREMENTS)[number]['key'];
export type ProductVariantDraft = Omit<ProductVariantInput, NumericVariantField> & Record<NumericVariantField, string>;
export type ProductDraft = Omit<ProductInput, 'variants' | 'sortOrder'> & { variants: ProductVariantDraft[]; sortOrder: string };
const priceFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

export const INPUT =
  'min-h-11 w-full rounded-lg border border-[#27313C] bg-[#0B0F14] px-3 py-2 text-sm text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent disabled:opacity-40';
export const BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-lg border border-[#27313C] px-4 text-sm text-[#F4F1EA] transition-colors hover:border-admin-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent disabled:cursor-not-allowed disabled:opacity-40';
export const PUBLICATION_LABELS: Record<string, string> = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đang bán',
  HIDDEN: 'Đã ẩn',
  ARCHIVED: 'Ngừng kinh doanh',
};
// Retired SKUs remain in the database for old orders, outside the editable variant limit.
export function editableVariants(variants: ProductVariantInput[]): ProductVariantInput[] {
  return variants.filter((variant) => variant.status !== 'INACTIVE');
}
export function productDraftFromInput(product: ProductInput): ProductDraft {
  return {
    ...product,
    sortOrder: String(product.sortOrder),
    variants: editableVariants(product.variants).map((variant) => ({
      ...variant,
      price: priceFormat.format(variant.price),
      originalPrice: variant.originalPrice === null ? '' : priceFormat.format(variant.originalPrice),
      lengthMm: variant.lengthMm?.toString() ?? '',
      widthMm: variant.widthMm?.toString() ?? '',
      heightMm: variant.heightMm?.toString() ?? '',
      weightGrams: variant.weightGrams?.toString() ?? '',
    })),
  };
}

function readPrice(raw: string, label: string): number | null {
  const value = raw.trim().replace(/[\u00a0\u202f]/g, ' ');
  if (!value) return null;
  if (!/^\d+$/.test(value) && !/^\d{1,3}([., ])\d{3}(?:\1\d{3})*$/.test(value)) {
    throw new Error(`${label} phải là số nguyên đồng, ví dụ 399000 hoặc 399.000.`);
  }
  const amount = Number(value.replace(/[., ]/g, ''));
  if (!Number.isSafeInteger(amount) || amount > MAX_UNIT_PRICE) {
    throw new Error(`${label} vượt quá giới hạn ${priceFormat.format(MAX_UNIT_PRICE)} đồng.`);
  }
  return amount;
}

function readMeasurement(raw: string, label: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value) || Number(value.replace(',', '.')) > 99999999.99) {
    throw new Error(`${label} phải là số hợp lệ với tối đa hai chữ số thập phân, ví dụ 12,5.`);
  }
  return Number(value.replace(',', '.'));
}

export function parseProductDraft(draft: ProductDraft): ProductInput {
  const sortOrder = draft.sortOrder.trim() || '0';
  if (!/^\d+$/.test(sortOrder) || Number(sortOrder) > 2147483647) {
    throw new Error('Thứ tự hiển thị phải là số nguyên từ 0 đến 2.147.483.647.');
  }
  const variants = draft.variants.map((variant, index) => {
    const context = `biến thể ${index + 1}`;
    const price = readPrice(variant.price, `Giá bán của ${context}`);
    if (price === null) throw new Error(`Nhập giá bán cho ${context}.`);
    const originalPrice = readPrice(variant.originalPrice, `Giá niêm yết của ${context}`);
    if (originalPrice !== null && originalPrice < price) {
      throw new Error(`Giá niêm yết của ${context} phải từ giá bán trở lên.`);
    }
    return {
      ...variant, price, originalPrice,
      lengthMm: readMeasurement(variant.lengthMm, `Chiều dài của ${context}`),
      widthMm: readMeasurement(variant.widthMm, `Chiều rộng của ${context}`),
      heightMm: readMeasurement(variant.heightMm, `Chiều cao của ${context}`),
      weightGrams: readMeasurement(variant.weightGrams, `Trọng lượng của ${context}`),
    };
  });
  return parseProductInput({ ...draft, sortOrder: Number(sortOrder), variants });
}

export function newVariant(): ProductVariantDraft {
  return {
    name: 'Mặc định',
    color: 'Mặc định',
    hex: '#737D89',
    price: '',
    originalPrice: '',
    lengthMm: '',
    widthMm: '',
    heightMm: '',
    weightGrams: '',
    status: 'ACTIVE',
  };
}
export function newProduct(categoryId: string): ProductDraft {
  return {
    categoryId,
    name: '',
    shortDescription: '',
    description: '',
    material: '',
    leadTime: '',
    layerHeight: '',
    source: 'ORIGINAL',
    productionMode: 'MADE_TO_ORDER',
    featured: false,
    badge: null,
    sortOrder: '',
    images: [],
    variants: [newVariant()],
  };
}
