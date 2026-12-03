import type { Metadata } from 'next';
import { ShippingPromotionManager } from '../../../src/components/promotions/ShippingPromotionManager';
export const metadata: Metadata = { title: 'Khuyến mãi vận chuyển | MinhLab', robots: { index: false, follow: false } };
export default function ShippingPromotionPage() { return <ShippingPromotionManager />; }
