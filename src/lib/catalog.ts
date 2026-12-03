// Tiện ích định dạng và tra cứu biến thể sản phẩm từ danh sách catalogue.
import type { ProductItem } from '../contracts/catalog';

/** Resolve price and availability from the selected SKU, never from localStorage. */
export function selectProductVariant(product: ProductItem, name?: string, variantId?: string): ProductItem | null {
  const variant = variantId ? product.variants.find(value=>value.id===variantId && value.available)
    : name ? product.variants.find(value => value.name === name && value.available)
    : product.variants.find(value => value.available);
  return variant ? {...product, price: variant.price, originalPrice: variant.originalPrice,
    dimensions: variant.dimensions, weight: variant.weight} : null;
}

export function productAvailability(product: ProductItem): string {
  if (!product.inStock) return 'Tạm hết hàng';
  return product.madeToOrder ? 'Nhận đặt trước' : 'Có sẵn tại xưởng';
}

export function productBadge(product: ProductItem): string {
  if (!product.inStock) return 'Tạm hết hàng';
  return product.madeToOrder ? 'Đặt trước' : 'Có sẵn';
}

export function getProductOffer(product: ProductItem) {
  return product.variants.find((variant) =>
    variant.available && getDiscountPercent(variant.price, variant.originalPrice) !== null,
  );
}

export function getDiscountPercent(price: number, originalPrice?: number): number | null {
  if (originalPrice === undefined || originalPrice <= 0 || price < 0 || price >= originalPrice) return null;
  return Math.floor((originalPrice - price) * 100 / originalPrice);
}
