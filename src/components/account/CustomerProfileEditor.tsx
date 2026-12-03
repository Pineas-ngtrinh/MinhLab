'use client';
// Biểu mẫu sửa thông tin liên hệ và quản lý sổ địa chỉ 2 cấp của khách hàng.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { ApiResponse } from '../../contracts/api';
import type { AuthUser } from '../../contracts/auth';
import type { CustomerAddressData } from '../../contracts/customer-addresses';
import { DeliveryAddressFields } from '../common/DeliveryAddressFields';
import { isValidPhone } from '../../domain/phone';
import { validateDeliveryAddress, validatePersonName } from '../../domain/contact-validation';

const inputClass = 'block min-h-11 w-full rounded-lg border border-[#27313C] bg-[#0F141A] px-3 text-base text-[#F4F1EA] focus:border-[#EB4037] focus:outline-none sm:text-sm';

export function CustomerProfileEditor({ user, onSaved }: { user: AuthUser; onSaved: () => void }) {
  const { updateCustomerProfile } = useAuth();
  const [address, setAddress] = useState<CustomerAddressData | null | undefined>(undefined);
  const [sameRecipient, setSameRecipient] = useState(true);
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submitLock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/customer/addresses', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const body: ApiResponse<CustomerAddressData[]> = await response.json();
        if (!response.ok || !body.success) throw new Error('Không thể tải địa chỉ.');
        if (controller.signal.aborted) return;
        const current = body.data.find(entry => entry.isDefault) ?? null;
        setAddress(current);
        setSameRecipient(!current || (current.recipientName === user.fullName && current.recipientPhone === user.phone));
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [retry, user.id, user.fullName, user.phone]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current || address === undefined) return;
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const fullName = field('fullName');
    const phone = field('phone');
    const recipientName = sameRecipient ? fullName : field('recipientName');
    const recipientPhone = sameRecipient ? phone : field('recipientPhone');
    const deliveryAddress = {
      addressLine: field('addressLine'),
      wardName: field('wardName'),
      provinceName: field('provinceName'),
    };
    const validationError =
      validatePersonName(fullName, 'Họ tên') ??
      (!isValidPhone(phone) ? 'Số điện thoại không hợp lệ. Ví dụ: 0901 234 567.' : null) ??
      validatePersonName(recipientName, 'Họ tên người nhận') ??
      (!isValidPhone(recipientPhone) ? 'Số điện thoại người nhận không hợp lệ. Ví dụ: 0901 234 567.' : null) ??
      validateDeliveryAddress(deliveryAddress);
    if (validationError) {
      setError(validationError);
      return;
    }
    submitLock.current = true;
    setSaving(true);
    setError('');
    try {
      await updateCustomerProfile({
        fullName,
        phone,
        deliveryAddress: {
          recipientName,
          recipientPhone,
          ...deliveryAddress,
        },
      });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể lưu thông tin cá nhân.');
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  if (loadError) return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-[#FF8179]">
      Chưa tải được địa chỉ giao hàng.
      <button type="button" className="min-h-11 px-2 underline" onClick={() => { setLoadError(false); setRetry(value => value + 1); }}>Thử lại</button>
    </div>
  );
  if (address === undefined) return <p role="status" className="text-sm text-[#A5ADB8]">Đang tải thông tin giao hàng…</p>;

  return (
    <form onSubmit={save} className="max-w-2xl space-y-4 rounded-2xl border border-[#27313C] bg-[#141A21] p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-[#F4F1EA]">Thông tin cá nhân</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-[#A5ADB8]">Họ và tên *
          <input name="fullName" defaultValue={user.fullName} className={inputClass} autoComplete="name" maxLength={120} required />
        </label>
        <label className="space-y-1 text-xs text-[#A5ADB8]">Số điện thoại *
          <input name="phone" type="tel" defaultValue={user.phone} className={inputClass} autoComplete="tel" maxLength={20} required />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-[#A5ADB8]">
        <input type="checkbox" checked={sameRecipient} onChange={event => setSameRecipient(event.target.checked)} />
        Tôi là người nhận tại địa chỉ mặc định
      </label>
      {!sameRecipient && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-[#A5ADB8]">Họ tên người nhận *
            <input name="recipientName" defaultValue={address?.recipientName} className={inputClass} autoComplete="shipping name" maxLength={120} required />
          </label>
          <label className="space-y-1 text-xs text-[#A5ADB8]">Số điện thoại người nhận *
            <input name="recipientPhone" type="tel" defaultValue={address?.recipientPhone} className={inputClass} autoComplete="shipping tel" maxLength={20} required />
          </label>
        </div>
      )}
      <DeliveryAddressFields key={address?.id ?? 'default-address'} address={address} />
      {error && <p role="alert" className="text-sm text-[#FF8179]">{error}</p>}
      <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-[#EB4037] px-4 text-sm font-semibold text-white disabled:opacity-40">
        {saving ? 'Đang lưu…' : 'Lưu thông tin'}
      </button>
    </form>
  );
}
