'use client';
// Tải dữ liệu bàn sản xuất và gửi thao tác của quản trị viên đến API xưởng.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiResponse } from '../../../contracts/api';
import type { ProductionWorkspace } from '../../../contracts/production';

export interface UseProductionWorkspaceOptions {
  isAuthReady: boolean;
  admin: boolean;
  userId?: string;
}

export interface ProductionSuccessFeedback {
  action: string;
  message: string;
  id: number;
}

function actionOf(input: unknown): string {
  if (input && typeof input === 'object' && 'action' in input && typeof input.action === 'string') {
    return input.action;
  }
  return 'UPDATE';
}

export function useProductionWorkspace({ isAuthReady, admin, userId }: UseProductionWorkspaceOptions) {
  const [loaded, setLoaded] = useState<{ owner: string; data: ProductionWorkspace } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastSuccess, setLastSuccess] = useState<ProductionSuccessFeedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [inFlightAction, setInFlightAction] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const lock = useRef(false);
  const retry = useRef<{ payload: string; key: string } | null>(null);
  const requestSeq = useRef(0);
  const activeAbort = useRef<AbortController | null>(null);
  const successCounter = useRef(0);

  const data = loaded?.owner === userId ? loaded?.data : null;

  const fetchLatest = useCallback(async (showSpinner: boolean) => {
    if (!isAuthReady || !admin || !userId) return;
    // Hủy lượt tải cũ để màn hình giữ kết quả của lượt mới nhất.
    activeAbort.current?.abort();
    const controller = new AbortController();
    activeAbort.current = controller;
    const seq = ++requestSeq.current;
    if (showSpinner) setLoading(true);
    try {
      const r = await fetch('/api/workshop/production', { cache: 'no-store', signal: controller.signal });
      const body: ApiResponse<ProductionWorkspace> = await r.json();
      if (!r.ok || !body.success) {
        throw new Error(body.error ?? 'Không tải được dữ liệu sản xuất.');
      }
      if (!controller.signal.aborted && seq === requestSeq.current) {
        setLoaded({ owner: userId, data: body.data });
        setError('');
      }
    } catch (cause: unknown) {
      if (!controller.signal.aborted && seq === requestSeq.current) {
        setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu.');
      }
    } finally {
      if (!controller.signal.aborted && seq === requestSeq.current) {
        setLoading(false);
      }
    }
  }, [isAuthReady, admin, userId]);

  useEffect(() => {
    if (!isAuthReady || !admin || !userId) return;
    const initial = window.setTimeout(() => void fetchLatest(false), 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !lock.current) {
        void fetchLatest(false);
      }
    }, 30_000);
    return () => {
      window.clearTimeout(initial);
      activeAbort.current?.abort();
      window.clearInterval(interval);
    };
  }, [isAuthReady, admin, userId, reload, fetchLatest]);

  async function send(input: unknown, successMessage?: string): Promise<boolean> {
    if (lock.current) return false;
    lock.current = true;
    const action = actionOf(input);
    setBusy(true);
    setInFlightAction(action);
    setError('');
    const payload = JSON.stringify(input);
    // Khi thử lại cùng thao tác, dùng lại mã để máy chủ tránh xử lý hai lần.
    if (retry.current?.payload !== payload) {
      retry.current = { payload, key: crypto.randomUUID() };
    }
    try {
      const r = await fetch('/api/workshop/production', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': retry.current.key },
        body: payload,
      });
      const body: ApiResponse<{ status?: string; explanation?: string }> = await r.json();
      if (!r.ok || !body.success) {
        throw new Error(body.error ?? 'Không thể lưu thay đổi này.');
      }
      retry.current = null;
      const isStale = body.data.status === 'STALE';
      const resolvedMessage = isStale
        ? 'Dữ liệu xưởng hoặc lịch máy vừa thay đổi nên phương án không còn khớp. Hãy bấm Lập lại phương án.'
        : body.data.explanation ?? successMessage ?? 'Đã cập nhật thành công.';
      setNotice(resolvedMessage);
      setLastSuccess({
        action: isStale ? 'STALE' : action,
        message: resolvedMessage,
        id: ++successCounter.current,
      });
      await fetchLatest(false);
      setReload((x) => x + 1);
      return true;
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Không thể lưu thay đổi này.');
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
      setInFlightAction(null);
    }
  }

  return {
    data,
    loading,
    error,
    notice,
    lastSuccess,
    busy,
    inFlightAction,
    reload,
    setError,
    clearFeedback: () => { setError(''); setNotice(''); setLastSuccess(null); },
    triggerReload: () => setReload((x) => x + 1),
    refresh: () => { void fetchLatest(true); setReload((x) => x + 1); },
    send,
  };
}
