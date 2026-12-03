// Xem trước tệp STL riêng tư trên phiếu in.
'use client';

import dynamic from 'next/dynamic';
import { useEffect, useId, useState } from 'react';

const STLViewerCanvas = dynamic(() => import('../print-request/STLViewerCanvas'), {
  ssr: false,
  loading: () => <div className="flex h-72 items-center justify-center text-sm text-[#A5ADB8]">Đang mở mô hình 3D…</div>,
});

type PreviewResult =
  | { key: string; status: 'ready'; file: File }
  | { key: string; status: 'error'; message: string };

// Dùng trạng thái quét và phân tích để quyết định khi nào được mở tệp.
export function PrivatePrintFilePreview({ fileId, filename, scanStatus, analysisStatus }: {
  fileId: string;
  filename: string;
  scanStatus: string;
  analysisStatus: string;
}) {
  const panelId = useId();
  // Lưu trạng thái mở khung xem và kết quả tải tệp.
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const isStl = filename.toLowerCase().endsWith('.stl');
  const previewKey = JSON.stringify([fileId, filename, scanStatus, analysisStatus]);
  const currentPreview = preview?.key === previewKey ? preview : null;

  // Tải tệp khi mở khung xem, hủy lượt tải khi đóng hoặc đổi tệp.
  useEffect(() => {
    if (!open || !isStl || scanStatus !== 'CLEAN' || analysisStatus !== 'COMPLETE') return;
    const controller = new AbortController();
    // Lấy tệp qua API riêng của phiếu sau khi đã kiểm tra trạng thái.
    void fetch(`/api/print-files/${encodeURIComponent(fileId)}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) {
          const payload = await response.json().catch(() => null) as { error?: unknown } | null;
          const serverError = typeof payload?.error === 'string' && payload.error.trim() ? payload.error.trim() : null;
          throw new Error(serverError ?? 'Không tải được file riêng tư. Hãy tải lại phiếu hoặc kiểm tra quyền truy cập.');
        }
        const blob = await response.blob();
        if (blob.size > 50 * 1024 * 1024) throw new Error('File lớn hơn giới hạn xem trước 50 MB. Bạn vẫn có thể tải file để mở bằng phần mềm kỹ thuật.');
        return new File([blob], filename, { type: 'model/stl' });
      }).then(file => {
        if (!controller.signal.aborted) {
          setPreview({ key: previewKey, status: 'ready', file });
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setPreview({ key: previewKey, status: 'error', message: error instanceof Error ? error.message : 'Không thể mở file xem trước.' });
        }
      });
    return () => controller.abort();
  }, [analysisStatus, fileId, filename, isStl, open, previewKey, scanStatus]);

  return <div className="space-y-2">
    {isStl ? <button type="button" className="inline-flex min-h-11 items-center rounded-lg border border-[#27313C] px-3 py-2 text-sm text-[#C8A261] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
      aria-expanded={open} aria-controls={panelId} onClick={() => {
        if (open) setPreview(null);
        setOpen(!open);
      }}>
      {open ? 'Đóng xem trước' : 'Xem mô hình 3D'}
    </button> : <p className="text-xs leading-5 text-[#A5ADB8]">File OBJ/STEP cần mở bằng phần mềm kỹ thuật. Tải file bên dưới để kiểm tra hình học.</p>}
    {/* Báo tiến độ quét và phân tích trước khi hiển thị mô hình. */}
    {open && <section id={panelId} className="space-y-2 rounded-xl border border-[#27313C] bg-[#08090C] p-2" aria-label={`Xem trước ${filename}`}>
      {scanStatus !== 'CLEAN' ? <p className="p-4 text-sm text-[#A5ADB8]">Chỉ xem mô hình sau khi file đã qua kiểm tra an toàn.</p>
        : analysisStatus !== 'COMPLETE' ? <p className="p-4 text-sm text-[#A5ADB8]">Đang chờ phân tích STL thành công trước khi mở xem trước.</p>
          : currentPreview === null ? <p role="status" className="p-4 text-sm text-[#A5ADB8]">Đang tải file riêng tư an toàn…</p>
            : currentPreview.status === 'error' ? <p role="alert" className="p-4 text-sm text-[#FFB0A7]">{currentPreview.message}</p>
              : <div className="h-72 overflow-hidden rounded-lg border border-[#27313C] sm:h-96">
                <STLViewerCanvas files={[currentPreview.file]} selectedFile={currentPreview.file} showAll={false} fdmSurface={false} filamentColor="#C8A261" wireframe={false} scalePercent={100} onSelect={() => undefined}/>
              </div>}
      <p className="px-2 pb-1 text-xs leading-5 text-[#737D89]">Xem hình học STL để kiểm tra file; đây không phải bản cắt lớp hay đường chạy máy.</p>
    </section>}
  </div>;
}
