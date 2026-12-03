'use client';
// Hook tải cấu hình khuyến mãi miễn phí vận chuyển (làm mới khi mở, focus, định kỳ và đúng mốc chuyển ngày theo giờ Việt Nam).

import { useEffect, useState } from 'react';
import type { ApiResponse } from '../contracts/api';
import type { ShippingPromotion } from '../contracts/shipping-promotion';
import { shippingPromotionActive } from '../domain/orders/shipping-promotion';

function nextBoundaryDelayMs(promotion: ShippingPromotion | null, now: number): number | null {
  if (!promotion?.enabled || !promotion.startsOn || !promotion.endsOn) return null;
  const start = Date.parse(promotion.startsOn + 'T00:00:00+07:00');
  const end = Date.parse(promotion.endsOn + 'T00:00:00+07:00') + 86_400_000;
  if (Number.isFinite(start) && now < start) return Math.min(start - now + 50, 2_147_483_647);
  if (Number.isFinite(end) && now < end) return Math.min(end - now + 50, 2_147_483_647);
  return null;
}

export function useShippingPromotion(enabled = true) {
  const [promotion, setPromotion] = useState<ShippingPromotion | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch('/api/shipping-promotion', { cache: 'no-store', signal: controller.signal });
        const body: ApiResponse<ShippingPromotion> = await response.json();
        if (!response.ok || !body.success) throw new Error(body.error ?? 'Không tải được khuyến mãi.');
        if (!controller.signal.aborted) {
          setPromotion(body.data);
          setNow(Date.now());
          setError('');
          setLoading(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setPromotion(null);
          setNow(Date.now());
          setError('Chưa tải được ưu đãi vận chuyển; phí vận chuyển cuối cùng sẽ được máy chủ xác nhận khi tạo đơn.');
          setLoading(false);
        }
      }
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 30_000);
    window.addEventListener('focus', load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [enabled]);

  // Tự cập nhật đúng thời điểm chương trình bắt đầu hoặc kết thúc theo giờ Việt Nam khi cửa sổ vẫn đang mở.
  useEffect(() => {
    if (!enabled) return;
    const delay = nextBoundaryDelayMs(promotion, now);
    if (delay === null) return;
    const boundaryTimer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(boundaryTimer);
  }, [enabled, promotion, now]);

  return {
    promotion,
    active: shippingPromotionActive(promotion, now),
    now,
    error,
    loading,
  };
}
