// Khối giới thiệu và nút dẫn sang trải nghiệm tour phòng lab 3D /phong-lab.
import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

export const HomeLabTeaser: React.FC = () => {
  return (
    <section className="studio-workshop py-12 sm:py-16 lg:py-20 px-4 sm:px-8 border-b border-white/[0.06]">
      <div className="max-w-6xl mx-auto w-full space-y-8 sm:space-y-10">

        {/* ============================================================== */}
        {/* HEADER — CINEMATIC WORKSHOP INTRO                              */}
        {/* ============================================================== */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="text-left space-y-4 max-w-2xl">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#F4F1EA] leading-[1.08]">
              Ghé xưởng MinhLab.
            </h2>
            <p id="home-lab-tour-description" className="text-sm sm:text-base text-[#A5ADB8] leading-relaxed">
              Trong tour phòng lab, bạn sẽ thấy cách xưởng kiểm tra tệp, in và hoàn thiện sản phẩm.
            </p>
          </div>

          <Link
            href="/phong-lab"
            aria-label="Khám phá không gian xưởng 3D MinhLab"
            className="group inline-flex min-h-11 shrink-0 self-start items-center gap-2 rounded-lg border border-white/[0.14] bg-white/[0.04] px-4 py-2 text-xs font-medium text-[#F4F1EA] transition-colors duration-150 hover:border-[#EB4037] hover:bg-[#EB4037] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] sm:text-sm md:self-center"
          >
            <span>Xem tour phòng lab</span>
            <ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>

        {/* ============================================================== */}
        {/* WIDESCREEN VISUAL STAGE (KHUNG ẢNH XƯỞNG TOÀN CẢNH)            */}
        {/* ============================================================== */}
        <Link
          href="/phong-lab"
          aria-label="Mở tour phòng lab MinhLab"
          aria-describedby="home-lab-tour-description"
          className="group relative block overflow-hidden rounded-2xl border border-white/[0.06] bg-[#090D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] focus-visible:ring-offset-4 focus-visible:ring-offset-[#08090C]"
        >
          <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full">
            <Image
              src="/images/minhlab-lab-resin-v2.png"
              alt="Mô phỏng 3D phòng lab MinhLab"
              fill
              sizes="(max-width: 1200px) 100vw, 1200px"
              className="object-cover object-center motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.02]"
            />

            <span className="absolute bottom-3 right-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/20 bg-[#08090C]/90 px-4 py-2 text-sm font-medium text-[#F4F1EA] sm:bottom-5 sm:right-5">
              Vào tour phòng lab
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
        </Link>

      </div>
    </section>
  );
};

export default HomeLabTeaser;
