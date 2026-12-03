import { readShippingPromotion, saveShippingPromotion } from '../repositories/promotions/shipping-promotion.repository';
import { validateShippingPromotion } from '../services/promotions/shipping-promotion';
export const ShippingPromotions = {
  read: readShippingPromotion,
  save: (value: unknown, actorId: string) => saveShippingPromotion(validateShippingPromotion(value), actorId),
};
