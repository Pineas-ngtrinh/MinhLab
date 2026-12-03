// Tải danh sách địa chỉ dùng chung cho các biểu mẫu giao hàng.
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { canonicalVietnamProvince, VIETNAM_PROVINCES_V2 } from '../domain/contact-validation';

export interface VietnamProvinceRecord {
  name: string;
  wards: string[];
}

// Bộ nhớ đệm dùng chung để chỉ tải tệp JSON địa chỉ 1 lần duy nhất mỗi phiên trình duyệt
let cachedRecords: VietnamProvinceRecord[] | null = null;
let inFlightRequest: Promise<VietnamProvinceRecord[]> | null = null;

// Kiểm tra dữ liệu JSON tải về có đúng dạng mảng { name, wards[] } hay không
function isProvinceRecordList(data: unknown): data is VietnamProvinceRecord[] {
  return (
    Array.isArray(data) &&
    data.length > 0 &&
    data.every(
      (item): item is VietnamProvinceRecord =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as VietnamProvinceRecord).name === 'string' &&
        Array.isArray((item as VietnamProvinceRecord).wards),
    )
  );
}

// Dùng chung một lượt tải cho các biểu mẫu đang mở.
function loadVietnamAddresses(retrying: boolean): Promise<VietnamProvinceRecord[]> {
  if (cachedRecords) return Promise.resolve(cachedRecords);
  if (inFlightRequest) return inFlightRequest;
  inFlightRequest = fetch('/data/vn-addresses-v2.json', { cache: retrying ? 'reload' : 'force-cache' })
    .then(async (response) => {
      if (!response.ok) throw new Error('Không thể tải danh sách tỉnh/thành và phường/xã.');
      const parsed: unknown = await response.json();
      if (!isProvinceRecordList(parsed)) throw new Error('Dữ liệu địa chính không hợp lệ.');
      cachedRecords = parsed;
      return parsed;
    })
    .catch((error) => {
      inFlightRequest = null;
      throw error;
    });
  return inFlightRequest;
}

/** Tải và lưu bộ nhớ đệm danh sách 34 tỉnh/thành & 3.321 phường/xã Việt Nam từ tệp tĩnh cục bộ. */
export function useVietnamAddresses() {
  const [records, setRecords] = useState<VietnamProvinceRecord[] | null>(cachedRecords);
  const [loadFailed, setLoadFailed] = useState(false);

  const [attempt, setAttempt] = useState(0);

  // Cho khách thử lại sau lỗi mạng và giữ ô nhập tay trong lúc chờ.
  const retry = useCallback(() => {
    setLoadFailed(false);
    setAttempt(previous => previous + 1);
  }, []);

  useEffect(() => {
    let active = true;
    loadVietnamAddresses(attempt > 0)
      .then((data) => {
        if (active) setRecords(data);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const provinces = useMemo<readonly string[]>(
    () => (records ? records.map((entry) => entry.name) : VIETNAM_PROVINCES_V2),
    [records],
  );

  // Vòng lặp gom danh sách phường/xã theo tên từng tỉnh để tra cứu nhanh
  const wardLookup = useMemo(() => {
    const map = new Map<string, readonly string[]>();
    if (!records) return map;
    for (const entry of records) {
      map.set(entry.name, entry.wards);
    }
    return map;
  }, [records]);

  // Chuẩn hóa tên tỉnh viết tắt (vd: TPHCM -> Thành phố Hồ Chí Minh)
  const resolveProvince = useCallback((rawProvince: string): string => {
    const trimmed = rawProvince.trim();
    if (!trimmed) return '';
    return canonicalVietnamProvince(trimmed) ?? trimmed;
  }, []);

  // Lấy danh sách phường/xã tương ứng với tỉnh đang chọn
  const getWards = useCallback(
    (provinceName: string): readonly string[] => {
      const trimmed = provinceName.trim();
      if (!trimmed) return [];
      const exact = wardLookup.get(trimmed);
      if (exact) return exact;
      const canonical = canonicalVietnamProvince(trimmed);
      return canonical ? (wardLookup.get(canonical) ?? []) : [];
    },
    [wardLookup],
  );

  return {
    provinces,
    loading: !records && !loadFailed,
    loadFailed,
    retry,
    retrying: attempt > 0 && !records && !loadFailed,
    resolveProvince,
    getWards,
  };
}
