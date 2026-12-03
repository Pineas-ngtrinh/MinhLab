// Khối giới thiệu dịch vụ in theo tệp STL và chế tác Art Toy của xưởng.
import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export const HomeServiceSection: React.FC = () => {
  return (
    <section className="px-4 py-12 sm:px-8 sm:py-16 lg:py-20">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 sm:gap-8 sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-12">
          <div className="max-w-2xl space-y-3">
            <h2 className="text-2xl font-semibold leading-tight tracking-tight text-[#F4F1EA] sm:text-3xl lg:text-4xl">
              Bạn có tệp 3D muốn in?
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-[#A5ADB8] sm:text-base">
              Gửi tệp .STL tối đa 50MB mỗi tệp để xưởng kiểm tra và tư vấn in FDM hoặc resin. Chi phí được xác nhận trước khi in.
            </p>
          </div>

          <Link
            href="/in-theo-file"
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#EB4037] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#FF5147] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] md:w-auto"
          >
            <span>Gửi tệp để kiểm tra</span>
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
};

export default HomeServiceSection;
