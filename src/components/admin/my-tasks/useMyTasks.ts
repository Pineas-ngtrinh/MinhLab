'use client';
// Hook tải danh sách việc được giao cho nhân viên xưởng (có phân trang phiếu thẩm định độc lập) và gửi lệnh idempotent.

import { useEffect, useRef, useState } from 'react';
import type { ApiResponse } from '../../../contracts/api';
import type { PrintRequestView, PrintRequestWorkspace } from '../../../contracts/print-requests';
import type { ProductionWorkspace } from '../../../contracts/production';

const REQUESTS_PAGE_SIZE = 25;

export interface UseMyTasksOptions {
  userId: string;
  initialProduction?: ProductionWorkspace | null;
  initialRequests?: PrintRequestWorkspace | null;
}

export function sanitizeAssignedRequests(items: PrintRequestView[], userId: string): PrintRequestView[] {
  const seen = new Set<string>();
  const result: PrintRequestView[] = [];
  for (const item of items) {
    if (item.assignedReviewerId !== userId || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function useMyTasks({ userId, initialProduction = null, initialRequests = null }: UseMyTasksOptions) {
  const [prodState, setProdState] = useState<{ owner: string; data: ProductionWorkspace } | null>(
    () => (initialProduction ? { owner: userId, data: initialProduction } : null),
  );
  const [reqState, setReqState] = useState<{ owner: string; data: PrintRequestWorkspace } | null>(
    () => (initialRequests ? { owner: userId, data: initialRequests } : null),
  );
  const [pageState, setPageState] = useState<{ owner: string; page: number }>(
    () => ({ owner: userId, page: initialRequests?.pagination.page ?? 1 }),
  );
  const [loading, setLoading] = useState(!initialProduction);
  const [requestsLoading, setRequestsLoading] = useState(!initialRequests);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestsError, setRequestsError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [reqRetry, setReqRetry] = useState(0);
  const lock = useRef(false);
  const retry = useRef<{ url: string; payload: string; key: string } | null>(null);

  const production = prodState?.owner === userId ? prodState.data : null;
  const requests = reqState?.owner === userId ? reqState.data : null;
  const requestPage = pageState.owner === userId ? pageState.page : 1;

  useEffect(() => {
    if (initialProduction) return;
    const controller = new AbortController();
    fetch('/api/workshop/production', { cache: 'no-store', signal: controller.signal })
      .then((r) => r.json() as Promise<ApiResponse<ProductionWorkspace>>)
      .then((prodRes) => {
        if (controller.signal.aborted) return;
        if (!prodRes.success) throw new Error(prodRes.error ?? 'Không tải được công việc sản xuất.');
        setProdState({ owner: userId, data: prodRes.data });
        setError('');
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Không tải được danh sách việc sản xuất.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [userId, reload, initialProduction]);

  useEffect(() => {
    if (initialRequests) return;
    const controller = new AbortController();
    fetch(`/api/print-requests?page=${requestPage}&pageSize=${REQUESTS_PAGE_SIZE}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((r) => r.json() as Promise<ApiResponse<PrintRequestWorkspace>>)
      .then((reqRes) => {
        if (controller.signal.aborted) return;
        if (!reqRes.success) throw new Error(reqRes.error ?? 'Không tải được phiếu yêu cầu in.');
        const clampedTotalPages = Math.max(1, reqRes.data.pagination.totalPages);
        if (reqRes.data.requests.length === 0 && requestPage > clampedTotalPages) {
          setPageState({ owner: userId, page: clampedTotalPages });
          return;
        }
        setReqState({
          owner: userId,
          data: {
            ...reqRes.data,
            requests: sanitizeAssignedRequests(reqRes.data.requests, userId),
          },
        });
        setRequestsError('');
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setRequestsError(err instanceof Error ? err.message : 'Không tải được danh sách phiếu thẩm định.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRequestsLoading(false);
      });
    return () => controller.abort();
  }, [userId, reload, requestPage, reqRetry, initialRequests]);

  function changeRequestPage(nextPage: number) {
    if (requestsLoading || busy) return;
    const totalPages = Math.max(1, requests?.pagination.totalPages ?? 1);
    const bounded = Math.min(Math.max(1, Math.trunc(nextPage)), totalPages);
    if (bounded === requestPage) return;
    setRequestsLoading(true);
    setRequestsError('');
    setPageState({ owner: userId, page: bounded });
  }

  function retryRequests() {
    if (requestsLoading) return;
    setRequestsLoading(true);
    setRequestsError('');
    setReqRetry((x) => x + 1);
  }

  function refresh() {
    setLoading(true);
    setRequestsLoading(true);
    setError('');
    setRequestsError('');
    setReload((x) => x + 1);
  }

  async function sendCommand(url: string, input: unknown, successMessage = 'Đã cập nhật công việc.'): Promise<boolean> {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    const payload = JSON.stringify(input);
    if (retry.current?.url !== url || retry.current?.payload !== payload) {
      retry.current = { url, payload, key: crypto.randomUUID() };
    }
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': retry.current.key },
        body: payload,
      });
      const body: ApiResponse<{ explanation?: string }> = await response.json();
      if (!response.ok || !body.success) {
        if (response.status === 403 || response.status === 409) {
          retry.current = null;
          setReload((x) => x + 1);
          throw new Error(body.error ?? 'Công việc vừa được đổi phân công hoặc cập nhật. Đã làm mới danh sách.');
        }
        throw new Error(body.error ?? 'Không thể cập nhật công việc.');
      }
      retry.current = null;
      setNotice(body.data?.explanation ?? successMessage);
      setReload((x) => x + 1);
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật công việc.');
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return {
    production,
    requests,
    loading,
    requestsLoading,
    busy,
    error,
    requestsError,
    notice,
    refresh,
    changeRequestPage,
    retryRequests,
    sendProduction: (input: unknown) => sendCommand('/api/workshop/production', input),
    sendRequest: (input: unknown, msg?: string) => sendCommand('/api/print-requests', input, msg),
  };
}
