'use client';
// Tải danh sách phiếu in và gửi thao tác như giao việc, báo giá hoặc chấp nhận báo giá.

import { useEffect, useRef, useState } from 'react';
import type { ApiResponse } from '../../contracts/api';
import type { PrintRequestWorkspace } from '../../contracts/print-requests';

export interface UsePrintRequestsOptions {
  userId?: string;
  isAuthReady: boolean;
  allowed: boolean;
}

export function usePrintRequests({ userId, isAuthReady, allowed }: UsePrintRequestsOptions) {
  const [loaded, setLoaded] = useState<{ owner: string; data: PrintRequestWorkspace } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const lock = useRef(false);
  const retry = useRef<{ payload: string; key: string } | null>(null);

  // Chỉ hiện danh sách đã tải cho đúng tài khoản đang đăng nhập.
  const data = loaded?.owner === userId ? loaded?.data : null;

  useEffect(() => {
    if (!isAuthReady || !allowed || !userId) return;
    const controller = new AbortController();
    const query = filter === 'ALL' ? '' : filter === 'MINE' ? '&mine=1' : `&status=${encodeURIComponent(filter)}`;
    fetch(`/api/print-requests?page=${page}${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async (r) => {
        const b: ApiResponse<PrintRequestWorkspace> = await r.json();
        if (!r.ok || !b.success) throw new Error(b.error ?? 'Không thể tải phiếu.');
        if (!controller.signal.aborted) {
          setLoaded({ owner: userId, data: b.data });
          setError('');
        }
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không thể tải phiếu.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [userId, isAuthReady, allowed, reload, filter, page]);

  async function send(input: unknown): Promise<boolean> {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError('');
    const payload = JSON.stringify(input);
    if (retry.current?.payload !== payload) {
      retry.current = { payload, key: crypto.randomUUID() };
    }
    try {
      const r = await fetch('/api/print-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': retry.current.key },
        body: payload,
      });
      const b: ApiResponse<{ number?: string }> = await r.json();
      if (!r.ok || !b.success) {
        if (r.status === 403 || r.status === 409) {
          // Tải lại danh sách khi quyền thao tác hoặc phiên bản phiếu đã thay đổi.
          retry.current = null;
          setReload((x) => x + 1);
        }
        throw new Error(b.error ?? 'Không thể ghi thao tác.');
      }
      retry.current = null;
      setNotice(b.data?.number ? `Đã tạo đơn ${b.data.number}.` : 'Đã cập nhật.');
      setReload((x) => x + 1);
      return true;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Không thể ghi thao tác.');
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return {
    data,
    error,
    notice,
    loading,
    busy,
    filter,
    changeFilter: (next: string) => { setFilter(next); setPage(1); setLoading(true); },
    changePage: (next: number) => { setPage(next); setLoading(true); },
    refresh: () => { setLoading(true); setReload((x) => x + 1); },
    reloadQuiet: () => setReload((x) => x + 1),
    send,
  };
}
