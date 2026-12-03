// Tính tiền sản phẩm và phí giao hàng từ bảng giá của xưởng.
import type { Material, PriceBreakdown, RateCard } from '../types';

function assertNonNegativeFinite(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${name} phải là số hữu hạn không âm.`);
}

// Quy đổi giây ra giờ và làm tròn một lần sau khi cộng các khoản.
export function priceFdm(massG: number, modelTimeS: number, material: Material, rateCard: RateCard): PriceBreakdown {
  assertNonNegativeFinite('Khối lượng', massG);
  assertNonNegativeFinite('Thời gian in', modelTimeS);
  if (!rateCard.profitIncludedInMaterialPrice) throw new Error('Đơn giá vật liệu phải gồm lợi nhuận.');
  const pricePerGram = rateCard.pricePerGramVnd[material];
  assertNonNegativeFinite('Đơn giá vật liệu', pricePerGram);
  assertNonNegativeFinite('Đơn giá điện mỗi giờ', rateCard.electricityVndPerHour);
  assertNonNegativeFinite('Công', rateCard.laborVnd);
  assertNonNegativeFinite('Phí ship', rateCard.shippingFeeVnd);
  assertNonNegativeFinite('Ngưỡng miễn ship', rateCard.freeShippingAboveProductVnd);
  if (rateCard.rounding !== 'half_up_vnd') throw new Error('Quy tắc làm tròn không được hỗ trợ.');

  // Tới đây model đã tính xong gram/thời gian; phần còn lại là công thức giá của xưởng.
  // Đơn giá nhựa đã gồm lợi nhuận, không cộng thêm lợi nhuận lần nữa.
  // Giá sản phẩm = gram × đơn giá nhựa + giờ in × đơn giá điện + công.
  // Ví dụ minh họa: 50 g × 1.000đ + 2 giờ × 3.500đ + 0đ công = 57.000đ, chưa ship.
  const materialVnd = massG * pricePerGram;
  // Chia 3.600 vì đầu vào là giây, còn đơn giá điện tính theo giờ.
  const electricityVnd = modelTimeS / 3600 * rateCard.electricityVndPerHour;
  const productVnd = Math.round(materialVnd + electricityVnd + rateCard.laborVnd);
  if (!Number.isSafeInteger(productVnd)) throw new RangeError('Giá vượt giới hạn số học.');

  // Phí giao hàng tách riêng; ngưỡng miễn phí và mức phí đều lấy từ rate card.
  const shippingVnd = productVnd >= rateCard.freeShippingAboveProductVnd ? 0 : Math.round(rateCard.shippingFeeVnd);
  return {
    materialVnd,
    electricityVnd,
    laborVnd: rateCard.laborVnd,
    productVnd,
    shippingVnd,
    orderTotalVnd: productVnd + shippingVnd,
    profitIncludedInMaterialPrice: true
  };
}
