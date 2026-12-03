import type { ShippingPromotion } from '../../contracts/shipping-promotion';

export function shippingPromotionActive(promotion: ShippingPromotion | null, now = Date.now()): boolean {
  if (!promotion?.enabled || !promotion.startsOn || !promotion.endsOn) return false;
  const start = Date.parse(promotion.startsOn + 'T00:00:00+07:00');
  const end = Date.parse(promotion.endsOn + 'T00:00:00+07:00') + 86400000;
  return now >= start && now < end;
}

export function shippingPromotionPeriod(promotion: ShippingPromotion): string {
  const date = (value: string | null) => value?.split('-').reverse().join('/') ?? '';
  return 'Miễn phí vận chuyển từ ' + date(promotion.startsOn) + ' đến hết ' + date(promotion.endsOn);
}
