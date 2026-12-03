'use client';
// Màn hình quản trị chương trình miễn phí vận chuyển theo ngày (chỉ ADMIN) tại /admin/khuyen-mai.

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Tag } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { ApiResponse } from '../../contracts/api';
import type { ShippingPromotion } from '../../contracts/shipping-promotion';
import { shippingPromotionActive, shippingPromotionPeriod } from '../../domain/orders/shipping-promotion';

function describeStatus(promotion: ShippingPromotion): { label: string; detail: string; active: boolean } {
  if (!promotion.enabled) {
    return {
      label: 'Đang tắt',
      detail: 'Đơn mua sản phẩm catalogue dùng mức phí thông thường: 30.000 ₫ (miễn phí từ 500.000 ₫).',
      active: false,
    };
  }
  if (!promotion.startsOn || !promotion.endsOn) {
    return {
      label: 'Chưa đủ ngày áp dụng',
      detail: 'Cần chọn đủ ngày bắt đầu và ngày kết thúc trước khi lưu.',
      active: false,
    };
  }
  if (shippingPromotionActive(promotion)) {
    return {
      label: 'Đang áp dụng',
      detail: `${shippingPromotionPeriod(promotion)} (giờ Việt Nam).`,
      active: true,
    };
  }
  const startMs = Date.parse(promotion.startsOn + 'T00:00:00+07:00');
  const now = Date.now();
  return {
    label: now < startMs ? 'Đã lên lịch (chưa đến ngày)' : 'Đã kết thúc',
    detail: `${shippingPromotionPeriod(promotion)} (giờ Việt Nam). Ngoài khoảng ngày này áp dụng phí thông thường.`,
    active: false,
  };
}

export function ShippingPromotionManager() {
  const { user, isAuthReady } = useAuth();
  const [saved, setSaved] = useState<ShippingPromotion | null>(null);
  const [draft, setDraft] = useState<ShippingPromotion | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const loadPromotion = useCallback(async (signal?: AbortSignal, showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError('');
    setConflict(false);
    try {
      const response = await fetch('/api/shipping-promotion', { cache: 'no-store', signal });
      const body: ApiResponse<ShippingPromotion> = await response.json();
      if (!response.ok || !body.success) throw new Error(body.error ?? 'Không tải được chương trình.');
      if (!signal?.aborted) {
        setSaved(body.data);
        setDraft(body.data);
        setError('');
      }
    } catch (cause: unknown) {
      if (!signal?.aborted) {
        setError(cause instanceof Error ? cause.message : 'Không tải được chương trình.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthReady || user?.role !== 'ADMIN') return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void loadPromotion(controller.signal, false); }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isAuthReady, user?.id, user?.role, loadPromotion]);

  if (!isAuthReady) {
    return (
      <div className="admin-theme min-h-screen bg-admin-canvas px-4 py-12 text-admin-text">
        <p role="status" className="mx-auto max-w-2xl text-sm text-admin-secondary">Đang kiểm tra tài khoản…</p>
      </div>
    );
  }

  if (user?.role !== 'ADMIN') {
    return (
      <div className="admin-theme min-h-screen bg-admin-canvas px-4 py-12 text-admin-text">
        <div className="mx-auto max-w-2xl space-y-4 rounded-xl border border-admin-border bg-admin-surface p-6">
          <h1 className="text-xl font-semibold">Khuyến mãi miễn phí vận chuyển</h1>
          <p className="text-sm text-admin-secondary">Chỉ tài khoản chủ shop (ADMIN) được xem và thay đổi lịch miễn phí vận chuyển.</p>
          <Link href={user ? '/admin' : '/dang-nhap'} className="inline-flex min-h-11 items-center rounded-lg bg-[#EB4037] px-4 text-sm font-medium text-white hover:bg-[#FF5147]">
            {user ? 'Về không gian làm việc' : 'Đăng nhập tài khoản chủ shop'}
          </Link>
        </div>
      </div>
    );
  }

  const savedStatus = saved ? describeStatus(saved) : null;
  const hasUnsavedChanges = Boolean(
    saved && draft && (
      saved.enabled !== draft.enabled
      || saved.startsOn !== draft.startsOn
      || saved.endsOn !== draft.endsOn
    ),
  );

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft || lock.current) return;
    setError('');
    setNotice('');
    setConflict(false);

    if (draft.enabled && (!draft.startsOn || !draft.endsOn)) {
      setError('Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc khi bật chương trình.');
      return;
    }
    if (draft.startsOn && draft.endsOn && draft.endsOn < draft.startsOn) {
      setError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
      return;
    }

    lock.current = true;
    setBusy(true);
    try {
      const response = await fetch('/api/shipping-promotion', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const body: ApiResponse<ShippingPromotion> = await response.json();
      if (!response.ok || !body.success) {
        if (response.status === 409) setConflict(true);
        throw new Error(body.error ?? 'Không lưu được chương trình.');
      }
      setSaved(body.data);
      setDraft(body.data);
      setConflict(false);
      setNotice('Đã lưu chương trình miễn phí vận chuyển.');
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Không lưu được chương trình.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const inputClass = 'block min-h-11 w-full rounded-lg border border-admin-border bg-admin-canvas px-3 text-base sm:text-sm text-admin-text [color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent';

  return (
    <div className="admin-theme min-h-screen bg-admin-canvas px-4 py-8 text-admin-text sm:px-6 sm:py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="space-y-3 border-b border-admin-border pb-4">
          <Link href="/admin" className="inline-flex min-h-10 items-center text-sm text-admin-accent hover:underline">
            ← Quản trị cửa hàng
          </Link>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-admin-muted">MINHLAB / KHUYẾN MÃI</p>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Tag aria-hidden="true" className="h-5 w-5 text-admin-accent" />
                Khuyến mãi miễn phí vận chuyển
              </h1>
            </div>
            <button
              type="button"
              disabled={loading || busy}
              onClick={() => void loadPromotion(undefined, true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-admin-border bg-admin-surface px-3.5 text-sm text-admin-text hover:bg-admin-subtle disabled:opacity-40"
            >
              <RefreshCw aria-hidden="true" className={`h-4 w-4 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} />
              Tải lại
            </button>
          </div>
          <p className="text-sm leading-6 text-admin-secondary">
            Áp dụng cho đơn mua sản phẩm catalogue mới trong khoảng ngày đã chọn theo giờ Việt Nam (tính đến hết ngày kết thúc). Ngoài thời gian này, phí giao hàng là 30.000 ₫ và miễn phí từ 500.000 ₫. Đơn cũ và báo giá in theo tệp giữ nguyên số tiền đã chốt.
          </p>
        </header>

        {error && (
          <div role="alert" className="space-y-3 rounded-xl border border-[#EB4037]/40 bg-[#EB4037]/10 p-4 text-sm text-[#FFB0A7]">
            <p>{error}</p>
            <div className="flex flex-wrap gap-2">
              {(!draft || conflict) && (
                <button
                  type="button"
                  disabled={loading || busy}
                  onClick={() => void loadPromotion(undefined, true)}
                  className="min-h-10 rounded-lg border border-[#C8A261] bg-[#C8A261] px-4 text-xs font-semibold text-[#0B0B0E] hover:bg-[#B89251] disabled:opacity-40"
                >
                  {conflict ? 'Tải cấu hình mới nhất' : 'Thử lại'}
                </button>
              )}
            </div>
          </div>
        )}

        {notice && (
          <p role="status" className="rounded-xl border border-[#6F9576]/40 bg-[#6F9576]/10 px-4 py-3 text-sm text-[#C9D8C8]">
            {notice}
          </p>
        )}

        {loading && !draft ? (
          <p role="status" className="py-8 text-sm text-admin-secondary">Đang tải cấu hình khuyến mãi…</p>
        ) : draft && saved && savedStatus ? (
          <>
            {/* Trạng thái đang lưu trên máy chủ: tách rõ khỏi bản nháp đang nhập để không gây hiểu lầm khi lưu lỗi hoặc xung đột */}
            <section aria-label="Trạng thái đang lưu trên hệ thống" className="space-y-1.5 rounded-xl border border-admin-border bg-admin-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-admin-muted">Đang lưu trên hệ thống (bản #{saved.revision})</p>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${savedStatus.active ? 'bg-[#6F9576]/20 text-[#9AD1A4]' : 'bg-admin-subtle text-admin-secondary'}`}>
                  {savedStatus.label}
                </span>
              </div>
              <p className="text-sm text-admin-text">{savedStatus.detail}</p>
              {hasUnsavedChanges && (
                <p className="text-xs text-[#C8A261]">Bạn có thay đổi chưa lưu; hệ thống vẫn đang dùng cấu hình phía trên cho tới khi lưu thành công.</p>
              )}
            </section>

            <form noValidate className="space-y-5 rounded-xl border border-admin-border bg-admin-surface p-5" onSubmit={(event) => void handleSubmit(event)}>
              <label htmlFor="promo-enabled" className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-admin-text">
                <input
                  id="promo-enabled"
                  type="checkbox"
                  checked={draft.enabled}
                  disabled={busy}
                  onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })}
                  className="h-4 w-4 accent-[#EB4037]"
                />
                <span>Bật chương trình miễn phí vận chuyển</span>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label htmlFor="promo-starts-on" className="block space-y-1.5 text-sm">
                  <span className="text-admin-secondary">Ngày bắt đầu</span>
                  <input
                    id="promo-starts-on"
                    className={inputClass}
                    type="date"
                    required={draft.enabled}
                    disabled={busy}
                    value={draft.startsOn ?? ''}
                    onChange={(event) => setDraft({ ...draft, startsOn: event.target.value || null })}
                  />
                </label>

                <label htmlFor="promo-ends-on" className="block space-y-1.5 text-sm">
                  <span className="text-admin-secondary">Ngày kết thúc (tính hết ngày)</span>
                  <input
                    id="promo-ends-on"
                    className={inputClass}
                    type="date"
                    min={draft.startsOn ?? undefined}
                    required={draft.enabled}
                    disabled={busy}
                    value={draft.endsOn ?? ''}
                    onChange={(event) => setDraft({ ...draft, endsOn: event.target.value || null })}
                  />
                </label>
              </div>

              {draft.startsOn && draft.endsOn && draft.endsOn >= draft.startsOn && (
                <p className="rounded-lg border border-admin-border bg-admin-canvas px-3.5 py-2.5 text-sm text-[#C8A261]">
                  Xem trước khung áp dụng: {shippingPromotionPeriod(draft)} (giờ Việt Nam).
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  className="min-h-11 rounded-lg bg-[#EB4037] px-5 text-sm font-semibold text-white hover:bg-[#FF5147] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent disabled:opacity-50"
                  disabled={busy}
                >
                  {busy ? 'Đang lưu…' : 'Lưu khuyến mãi'}
                </button>
                {hasUnsavedChanges && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { setDraft(saved); setError(''); setConflict(false); }}
                    className="min-h-11 rounded-lg border border-admin-border px-4 text-sm text-admin-secondary hover:text-admin-text disabled:opacity-40"
                  >
                    Hoàn tác thay đổi
                  </button>
                )}
              </div>
            </form>
          </>
        ) : null}
      </div>
    </div>
  );
}
