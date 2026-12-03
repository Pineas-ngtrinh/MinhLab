'use client';
// Khách chấm sao và gửi góp ý riêng cho xưởng, có thể sửa lại sau khi đã gửi.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import type { ApiResponse } from '../../contracts/api';
import type { OrderFeedbackData } from '../../contracts/orders';

export function OrderFeedbackForm({ orderNumber, token, initial }: { orderNumber: string; token: string; initial?: OrderFeedbackData }) {
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [saved, setSaved] = useState(initial);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  // Chặn bấm gửi liên tiếp trước khi giao diện kịp cập nhật trạng thái.
  const locked = useRef(false);
  const section = useRef<HTMLElement>(null);

  // Link có #gop-y thì cuộn thẳng tới biểu mẫu.
  useEffect(() => {
    if (window.location.hash === '#gop-y') section.current?.scrollIntoView();
  }, []);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating || locked.current) return;

    locked.current = true;
    setSending(true);
    setStatus('');
    setError('');

    try {
      // Server kiểm tra quyền xem đơn; token được gửi kèm nếu khách mở bằng link theo dõi.
      const response = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/feedback`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Order-Tracking-Token': token } : {}) },
        body: JSON.stringify({ rating, comment: comment.trim() }),
      });
      const body: ApiResponse<OrderFeedbackData> | null = await response.json().catch(() => null);
      if (!response.ok || !body?.success) throw new Error(body && !body.success ? body.error : 'Chưa thể gửi góp ý. Vui lòng thử lại.');

      setSaved(body.data);
      setStatus('Cảm ơn bạn đã chia sẻ. MinhLab đã nhận được góp ý của bạn.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa thể gửi góp ý. Vui lòng thử lại.');
    } finally {
      locked.current = false;
      setSending(false);
    }
  }

  // Không gửi lại khi số sao và nội dung vẫn giống bản đã lưu.
  const unchanged = saved?.rating === rating && (saved.comment ?? '') === comment.trim();

  return (
    <section id="gop-y" ref={section} className="scroll-mt-28 space-y-3 rounded-xl border border-[#27313C] bg-[#141A21] p-4 sm:p-5" aria-labelledby="feedback-title">
      <div className="space-y-1.5">
        <h2 id="feedback-title" className="text-lg font-semibold text-[#F4F1EA]">Góp ý cho MinhLab</h2>
        <p className="text-sm leading-6 text-[#A5ADB8]">Chia sẻ điều bạn hài lòng và điều xưởng nên làm tốt hơn. Góp ý của bạn giúp MinhLab cải thiện sản phẩm và dịch vụ.</p>
        <p className="text-xs text-[#A5ADB8]">Góp ý được gửi riêng đến MinhLab.</p>
      </div>
      <form onSubmit={send} className="space-y-3">
        <fieldset disabled={sending}>
          <legend className="text-sm font-medium text-[#F4F1EA]">Bạn hài lòng với đơn hàng ở mức nào?</legend>
          <div className="mt-1 flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map(value => (
              <label key={value} className="cursor-pointer">
                <input className="peer sr-only" type="radio" name="order-rating" value={value} required aria-label={`${value} sao`}
                  checked={rating === value} onChange={() => { setRating(value); setStatus(''); }} />
                <span aria-hidden="true" className={`flex h-11 w-11 items-center justify-center rounded-lg peer-focus-visible:ring-2 peer-focus-visible:ring-[#C8A261] ${rating >= value ? 'text-[#E2C18B]' : 'text-[#8C929C]'}`}>
                  <Star aria-hidden="true" className={`h-6 w-6 ${rating >= value ? 'fill-current' : ''}`} />
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block space-y-1.5 text-sm text-[#F4F1EA]">
          <span>Góp ý thêm <span className="text-xs text-[#A5ADB8]">(tùy chọn)</span></span>
          <textarea rows={3} maxLength={1000} value={comment} disabled={sending}
            onChange={event => { setComment(event.target.value); setStatus(''); }}
            placeholder="Ví dụ: Điểm bạn thích ở sản phẩm, cách đóng gói hoặc quá trình nhận hàng…"
            className="block w-full resize-y rounded-lg border border-[#27313C] bg-[#0F141A] px-3 py-2.5 text-base text-[#F4F1EA] focus:border-[#C8A261] focus:outline-none sm:text-sm" />
        </label>
        {error && <p role="alert" className="text-sm text-[#FF8179]">{error}</p>}
        {(status || saved) && <p role="status" className="text-sm text-[#B4D1BA]">{status || 'MinhLab đã nhận góp ý của bạn.'}</p>}
        <button type="submit" disabled={sending || !rating || unchanged}
          className="min-h-11 rounded-lg bg-[#EB4037] px-4 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] disabled:opacity-40">
          {sending ? 'Đang gửi…' : saved ? 'Lưu góp ý' : 'Gửi góp ý'}
        </button>
      </form>
    </section>
  );
}
