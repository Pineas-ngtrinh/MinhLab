'use client';
// Nút liên hệ nổi góc màn hình giúp khách nhắn Zalo/Email nhanh tới xưởng.

import { useState } from 'react';
import { ArrowUpRight, MessageCircle, Phone, X } from 'lucide-react';
import { SITE_CONFIG } from '../../config/site.config';
import { ModalDialog } from './ModalDialog';

const { phone, socials } = SITE_CONFIG.contact;
const linkClass = 'flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium text-[#F4F1EA] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]';

interface ContactWidgetProps {
  hasMobileBar?: boolean;
}

export function ContactWidget({ hasMobileBar = true }: ContactWidgetProps) {
  const [open, setOpen] = useState(false);
  const mobileOffset = hasMobileBar
    ? 'bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))]'
    : 'bottom-6';
  const dialogOffset = hasMobileBar
    ? 'mb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:mb-0'
    : '';

  return (
    <>
      <button
        type="button"
        aria-label="Liên hệ MinhLab"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={`fixed ${mobileOffset} right-4 z-30 hidden h-11 items-center gap-2 rounded-full border border-[#C8A261]/50 bg-[#191B1C] px-3 text-sm font-semibold text-[#E2C18B] shadow-lg transition-colors hover:bg-[#292B2C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] lg:inline-flex lg:bottom-6 lg:right-6`}
      >
        <MessageCircle aria-hidden="true" className="h-[18px] w-[18px]" />
        <span className="hidden md:inline">Liên hệ</span>
      </button>

      {open && (
        <ModalDialog
          title="Liên hệ MinhLab"
          onDismiss={() => setOpen(false)}
          className="items-end !justify-end !bg-black/25 p-4 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] !backdrop-blur-none md:p-6"
        >
          <div className={`${dialogOffset} w-full max-w-[18rem] rounded-xl border border-[#303334] bg-[#191B1C] p-2 shadow-2xl`}>
            <div className="flex items-center justify-between border-b border-white/10 pl-3">
              <h2 className="text-sm font-semibold text-[#F4F1EA]">Liên hệ MinhLab</h2>
              <button
                type="button"
                aria-label="Đóng liên hệ"
                onClick={() => setOpen(false)}
                className="grid h-11 w-11 place-items-center rounded-lg text-[#A5ADB8] hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <ul className="mt-1">
              {socials.zalo && (
                <li>
                  <a href={socials.zalo} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    <MessageCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-[#E2C18B]" />
                    Chat Zalo
                    <ArrowUpRight aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 text-[#A5ADB8]" />
                  </a>
                </li>
              )}
              <li>
                <a href={`tel:${phone.replace(/\s+/g, '')}`} className={linkClass}>
                  <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-[#E2C18B]" />
                  Hotline {phone}
                </a>
              </li>
              {socials.facebook && (
                <li>
                  <a href={socials.facebook} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center rounded-sm bg-[#1877F2] text-xs font-bold leading-none text-white">f</span>
                    Fanpage Facebook
                    <ArrowUpRight aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 text-[#A5ADB8]" />
                  </a>
                </li>
              )}
            </ul>
          </div>
        </ModalDialog>
      )}
    </>
  );
}
