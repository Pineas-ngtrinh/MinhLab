'use client';
// Hook quản lý trạng thái đang tải/thành công/lỗi của mô hình 3D GLB.
import { useCallback, useEffect, useRef, useState } from 'react';

/** A pending GLB/chunk must end in a usable still image, never an endless loading label. */
export function useModelLoadState(enabled: boolean, timeoutMs = 15_000) {
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const clearTimer = useCallback(() => { if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; } }, []);
    const loaded = useCallback(() => { clearTimer(); setReady(true); }, [clearTimer]);
    const fail = useCallback(() => { clearTimer(); setFailed(true); }, [clearTimer]);
    const retry = useCallback(() => { clearTimer(); setReady(false); setFailed(false); setAttempt(value => value + 1); }, [clearTimer]);
    useEffect(() => {
        if (!enabled || ready || failed) return;
        timer.current = setTimeout(fail, timeoutMs);
        return clearTimer;
    }, [enabled, ready, failed, attempt, timeoutMs, fail, clearTimer]);
    return { ready, failed, attempt, loaded, fail, retry };
}
