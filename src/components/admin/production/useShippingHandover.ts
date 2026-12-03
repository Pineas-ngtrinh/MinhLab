'use client';
// Hook quản lý danh sách bàn giao vận chuyển (READY_TO_SHIP & SHIPPED) ở tầng ProductionManager để giữ bản nháp ĐVVC/mã vận đơn khi chuyển bước.

import { useCallback, useEffect, useRef, useState } from 'react';
import { shortOrderNumber } from '../../../lib/format';

export interface ShippingOrder {
  orderNumber: string;
  customerName: string;
  shippingRecipientName?: string;
  shippingRecipientPhone?: string;
  shippingAddress?: string;
  shippingWardName?: string;
  shippingProvinceName?: string;
  orderStatus: 'READY_TO_SHIP' | 'SHIPPED';
  items: { itemName: string; quantity: number }[];
  shipment?: { carrierName?: string | null; trackingNumber?: string | null } | null;
}

export interface ShippingHandoverState {
  readyOrders: ShippingOrder[];
  shippedOrders: ShippingOrder[];
  loading: boolean;
  busyOrder: string | null;
  error: string;
  notice: string;
  carrierByOrder: Record<string, string>;
  trackingByOrder: Record<string, string>;
  setCarrier: (orderNumber: string, value: string) => void;
  setTracking: (orderNumber: string, value: string) => void;
  reload: () => void;
  updateStatus: (orderNumber: string, newStatus: 'SHIPPED' | 'COMPLETED') => Promise<boolean>;
}

export function useShippingHandover(enabled: boolean, reloadKey: number, onUpdated: () => void): ShippingHandoverState {
  const [readyOrders, setReadyOrders] = useState<ShippingOrder[]>([]);
  const [shippedOrders, setShippedOrders] = useState<ShippingOrder[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [carrierByOrder, setCarrierByOrder] = useState<Record<string, string>>({});
  const [trackingByOrder, setTrackingByOrder] = useState<Record<string, string>>({});
  const requestSeq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const lockRef = useRef(false);

  const loadOrders = useCallback(async (showSpinner = false) => {
    if (!enabled) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeq.current;
    if (showSpinner) setLoading(true);
    try {
      const [readyRes, shippedRes] = await Promise.all([
        fetch('/api/admin/orders?status=READY_TO_SHIP&pageSize=50', { cache: 'no-store', signal: controller.signal }),
        fetch('/api/admin/orders?status=SHIPPED&pageSize=50', { cache: 'no-store', signal: controller.signal }),
      ]);
      const [readyBody, shippedBody] = await Promise.all([
        readyRes.json() as Promise<{ success?: boolean; data?: ShippingOrder[]; error?: string }>,
        shippedRes.json() as Promise<{ success?: boolean; data?: ShippingOrder[]; error?: string }>,
      ]);
      if (!readyRes.ok || !readyBody.success) throw new Error(readyBody.error ?? 'Không tải được đơn sẵn sàng giao.');
      if (!shippedRes.ok || !shippedBody.success) throw new Error(shippedBody.error ?? 'Không tải được đơn đang giao.');
      if (!controller.signal.aborted && seq === requestSeq.current) {
        setReadyOrders(readyBody.data ?? []);
        setShippedOrders(shippedBody.data ?? []);
        setError('');
      }
    } catch (cause) {
      if (!controller.signal.aborted && seq === requestSeq.current) {
        setError(cause instanceof Error ? cause.message : 'Không tải được danh sách giao hàng.');
      }
    } finally {
      if (!controller.signal.aborted && seq === requestSeq.current) {
        setLoading(false);
      }
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => void loadOrders(false), 0);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [enabled, reloadKey, loadOrders]);

  async function updateStatus(orderNumber: string, newStatus: 'SHIPPED' | 'COMPLETED'): Promise<boolean> {
    if (lockRef.current) return false;
    lockRef.current = true;
    setBusyOrder(orderNumber);
    setError('');
    setNotice('');
    try {
      const carrierName = (carrierByOrder[orderNumber] ?? '').trim();
      const trackingNumber = (trackingByOrder[orderNumber] ?? '').trim();
      const payload = newStatus === 'SHIPPED' && (carrierName || trackingNumber)
        ? { orderNumber, newStatus, handoff: { carrierName, trackingNumber } }
        : { orderNumber, newStatus };

      const response = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !body.success) {
        throw new Error(body.error ?? 'Không cập nhật được trạng thái giao hàng.');
      }
      setNotice(
        newStatus === 'SHIPPED'
          ? `Đã bàn giao đơn ${shortOrderNumber(orderNumber)} cho đơn vị vận chuyển.`
          : `Đã hoàn tất đơn ${shortOrderNumber(orderNumber)}.`,
      );
      await loadOrders(false);
      onUpdated();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không cập nhật được trạng thái giao hàng.');
      return false;
    } finally {
      lockRef.current = false;
      setBusyOrder(null);
    }
  }

  return {
    readyOrders,
    shippedOrders,
    loading,
    busyOrder,
    error,
    notice,
    carrierByOrder,
    trackingByOrder,
    setCarrier: (orderNumber, value) => setCarrierByOrder((prev) => ({ ...prev, [orderNumber]: value })),
    setTracking: (orderNumber, value) => setTrackingByOrder((prev) => ({ ...prev, [orderNumber]: value })),
    reload: () => { void loadOrders(true); },
    updateStatus,
  };
}
