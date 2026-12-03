// Biểu mẫu xem trước mô hình và ước tính chi phí in.
'use client';

import React from 'react';
import { SITE_CONFIG } from '../../config/site.config';

import { usePrintRequest } from './usePrintRequest';
import { PrintFilePanel } from './PrintFilePanel';
import { PrintConfigurationPanel } from './PrintConfigurationPanel';
import { RequestSubmissionForm } from '../print-requests/RequestSubmissionForm';
import { PrintSummaryModal } from './PrintSummaryModal';
import { describePrintSettings } from './print-request-settings';

// Dùng chung dữ liệu cho vùng xem tệp, phần cấu hình và bản tóm tắt.
export const PrintRequestForm: React.FC = () => {
  const model = usePrintRequest();
  const {
    handleValidate,
  } = model;
  // Chuyển sang hướng dẫn liên hệ trực tiếp khi khách chọn resin.
  if (model.technology === 'RESIN') {
    return <section className="mx-auto max-w-4xl space-y-6 px-4 py-10 text-[#F4F1EA] sm:px-8" aria-label="Liên hệ in resin">
      <h1 className="text-3xl font-semibold">In resin tại MinhLab</h1>
      <p className="max-w-2xl text-base leading-7 text-[#A5ADB8]">Liên hệ trực tiếp để shop xem mẫu, tư vấn vật liệu, màu sắc, hoàn thiện và báo giá in resin.</p>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <a href={SITE_CONFIG.contact.socials.zalo} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#EB4037] px-5 py-3 font-medium text-white focus-visible:ring-2 focus-visible:ring-[#C8A261]">Chat Zalo</a>
        <a href={SITE_CONFIG.contact.socials.facebook} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#27313C] px-5 py-3 focus-visible:ring-2 focus-visible:ring-[#C8A261]">Nhắn Fanpage</a>
        <a href={`tel:${SITE_CONFIG.contact.phone.replace(/\s/g, '')}`} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#27313C] px-5 py-3 focus-visible:ring-2 focus-visible:ring-[#C8A261]">Hotline {SITE_CONFIG.contact.phone}</a>
      </div>
      <button type="button" onClick={() => { model.setTechnology('FDM'); model.setMaterial('PLA Basic'); }} className="min-h-11 py-2 text-sm text-[#C8A261] underline focus-visible:ring-2 focus-visible:ring-[#C8A261]">Quay lại báo giá FDM</button>
    </section>;
  }
  return ((
    <section
      id="in-theo-file"
      className="pt-4 sm:pt-6 pb-14 sm:pb-16 px-4 sm:px-8 bg-transparent text-[#F4F1EA] w-full max-w-full overflow-hidden"
      aria-label="Khu vực gửi tệp in 3D theo yêu cầu"
    >
      <div className="max-w-7xl mx-auto w-full">
        {/* Tiêu đề & Giới thiệu Section */}
        <div className="max-w-3xl mb-8 sm:mb-10 space-y-3 text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-[#141A21] border border-[#27313C] text-[10px] sm:text-[11px] font-mono tracking-wider text-[#A5ADB8] uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-[#EB4037]" />
            <span>GỬI FILE IN · MINHLAB 3D</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#F4F1EA] leading-tight">
            In 3D theo file của bạn
          </h1>

          <p className="text-sm sm:text-base text-[#A5ADB8] leading-relaxed">
            Chọn một hoặc nhiều STL để xem nhựa, thời gian in và giá tham khảo FDM. Giá tham khảo áp dụng cho in một màu; phối nhiều màu trên cùng sản phẩm cần xưởng tư vấn trực tiếp và báo giá riêng. File chỉ tải lên xưởng khi bạn gửi yêu cầu.
          </p>
        </div>

        <ol aria-label="Các bước đặt in FDM" className="mb-6 grid gap-3 text-sm sm:grid-cols-3"><li className="border-b border-[#27313C] pb-3"><strong>1. Chọn file</strong><p className="mt-1 text-[#A5ADB8]">Xem giá tham khảo hoặc yêu cầu tư vấn.</p></li><li className="border-b border-[#27313C] pb-3"><strong>2. Shop kiểm tra & báo giá</strong><p className="mt-1 text-[#A5ADB8]">Shop xác nhận file, vật liệu và yêu cầu.</p></li><li className="border-b border-[#27313C] pb-3"><strong>3. Bạn đồng ý để in</strong><p className="mt-1 text-[#A5ADB8]">Xác nhận báo giá cuối và thanh toán.</p></li></ol>
        {/* Chọn tệp, xem mô hình và tính giá tham khảo ngay trên trình duyệt. */}
        <form onSubmit={handleValidate} className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-8 items-start">
          <PrintFilePanel model={model} />
          <PrintConfigurationPanel model={model} />

        </form>
        {/* Tệp được tải lên khi khách gửi biểu mẫu yêu cầu in chính thức. */}
        <div id="official-print-request" className="scroll-mt-24">
          <RequestSubmissionForm preset={{file:model.rawFile,technology:model.technology,needsConsultation:model.referenceQuote?.status !== 'ready',quantity:Number(model.quantity),material:model.material,color:model.color,purpose:describePrintSettings(model.purpose,model.scalePercent,model.infillPercent,model.layerHeight),note:model.notes,name:model.fullName,phone:model.phone,rights:model.confirmedRights,validationError:!model.hasValidScale ? 'Tỷ lệ in phải nằm trong khoảng 1% đến 5000%.' : !model.hasValidQuantity ? 'Số lượng phải là số nguyên từ 1 đến 100.' : null}} />
        </div>

      </div>

      <PrintSummaryModal model={model} />

    </section>
  ));
};

export default PrintRequestForm;
