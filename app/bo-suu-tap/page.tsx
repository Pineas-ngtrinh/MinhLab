// Trang danh mục /bo-suu-tap: đọc sản phẩm đang bán từ PostgreSQL và render bộ sưu tập cho khách.
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { CatalogSection } from '../../src/components/products/CatalogSection';
import { CatalogNotice } from '../../src/components/products/CatalogNotice';
import { ArrowRight } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Bộ sưu tập | MinhLab',
  description: 'Khám phá mô hình, đồ chơi phục dựng và phụ kiện in 3D do xưởng MinhLab hoàn thiện thủ công.',
};

export default function BoSuuTapPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-8 sm:pb-12">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-white/[0.1] pb-4 sm:mb-5 sm:pb-5">
        <div>
          <span aria-hidden="true" className="mb-3 block h-0.5 w-8 rounded-full bg-[#EB4037]" />
          <h1 className="text-3xl font-semibold leading-tight tracking-[-0.04em] text-[#F4F1EA] sm:text-5xl">
            Bộ sưu tập
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#A5ADB8] sm:mt-3 sm:text-base">
            Mô hình sưu tầm, đồ chơi phục dựng và phụ kiện do xưởng MinhLab hoàn thiện.
          </p>
        </div>
        <Link href="/in-theo-file" className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-[#F4F1EA] transition-colors hover:text-[#FF8179] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EB4037]">
          Có mẫu riêng? In theo tệp
          <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
        </Link>
      </header>

      <Suspense fallback={<CatalogNotice state="loading" />}>
        <CatalogSection view="collection" />
      </Suspense>
    </div>
  );
}
