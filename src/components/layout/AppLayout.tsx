'use client';
// Khung bố cục chung của website: gắn Header, Footer, giỏ hàng CartDrawer, CheckoutModal và widget liên hệ.

import React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { ShoppingBag } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { CartProvider } from '../../context/CartContext';
import { AuthProvider, useAuth } from '../../context/AuthContext';
import { Header } from '../common/Header';
import { Footer } from '../common/Footer';
import { ContactWidget } from '../common/ContactWidget';
import { useCart } from '../../context/CartContext';
import { useActiveViewers } from '../../hooks/useActiveViewers';

const CartDrawer = dynamic(() => import('../common/CartDrawer'));
const CheckoutModal = dynamic(() => import('../checkout/CheckoutModal'));

interface AppLayoutProps {
  children: React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const pathname = usePathname();
  const isSubpage = pathname !== '/';
  const isAccountRoute = pathname === '/tai-khoan' || pathname.startsWith('/tai-khoan/');
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');
  const isWorkspaceRoute = isAdminRoute || isAccountRoute;
  const activeViewers = useActiveViewers(!isAdminRoute);

  return (
    <AuthProvider>
      <CartProvider>
        <div className={`${isWorkspaceRoute ? '' : 'site-shell'} min-h-screen text-[#F4F1EA] flex flex-col justify-between selection:bg-[#EB4037]/20 selection:text-[#F4F1EA] w-full max-w-full relative ${pathname === '/' ? 'studio-shell overflow-x-clip' : isAccountRoute ? 'overflow-x-clip' : 'overflow-x-hidden'}`}>

        {/* Thanh Điều Hướng Cố Định Dùng Chung */}
        {!isWorkspaceRoute && <Header />}

        {isWorkspaceRoute && pathname !== '/admin' && (
          <header className={`${isAccountRoute ? 'sticky top-0' : 'relative'} z-10 border-b border-white/[0.08] bg-[#08090C]`}>
            <div className="mx-auto flex min-h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
              <Link
                href="/"
                aria-label="MinhLab — Về trang chủ"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold tracking-wide text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
              >
                <span className="relative h-8 w-24 shrink-0 sm:w-28">
                  <Image src="/images/logo.png" alt="MinhLab" fill sizes="(max-width: 640px) 96px, 112px" preload className="object-contain object-left" />
                </span>
                <span className="hidden text-xs font-normal text-[#737D89] sm:inline">/ {isAdminRoute ? 'Cổng xưởng' : 'Tài khoản'}</span>
              </Link>
              {isAccountRoute ? <AccountShoppingActions /> : (
                <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-xs text-[#A5ADB8] transition-colors hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]">
                  Về cửa hàng <span aria-hidden="true">↗</span>
                </Link>
              )}
            </div>
          </header>
        )}

        {/* Nội Dung Trang Hiện Tại */}
        <main className={`w-full max-w-full flex-1 relative z-[1] ${isWorkspaceRoute ? '' : isSubpage ? 'pt-20 sm:pt-24 lg:pt-28' : ''}`}>
          <SessionNotice />
          {children}
        </main>

        {/* Chân Trang Dùng Chung */}
        {!isWorkspaceRoute && <Footer activeViewers={activeViewers} />}

        {!isAdminRoute && (
          <>
            <ContactWidget key={pathname} hasMobileBar={!isAccountRoute} />
            <GlobalCommerceOverlays />
          </>
        )}
      </div>
      </CartProvider>
    </AuthProvider>
  );
};

function SessionNotice() {
  const { sessionUnavailable, retrySession } = useAuth();
  if (!sessionUnavailable) return null;
  return (
    <div role="alert" className="mx-4 my-4 flex max-w-7xl flex-wrap items-center justify-between gap-2 rounded-lg border border-[#27313C] bg-[#141A21] px-4 py-2 text-sm xl:mx-auto">
      <p>Chưa kết nối được để kiểm tra phiên đăng nhập.</p>
      <button type="button" onClick={retrySession} className="min-h-11 rounded-md px-3 font-medium text-[#E2C18B] hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#EB4037]">Thử lại</button>
    </div>
  );
}

function AccountShoppingActions() {
  const { openCart, totalCount } = useCart();

  return (
    <nav aria-label="Mua sắm" className="flex shrink-0 items-center gap-2">
      <Link href="/bo-suu-tap" className="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-[#A5ADB8] transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#EB4037]">
        Mua hàng
      </Link>
      <button type="button" onClick={openCart} aria-label={`Mở giỏ hàng, hiện có ${totalCount} sản phẩm`}
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-[#F4F1EA] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]">
        <ShoppingBag aria-hidden="true" className="h-4 w-4" />
        {totalCount > 0 && <span aria-hidden="true" className="text-xs text-[#E2C18B]">{totalCount}</span>}
      </button>
    </nav>
  );
}

function GlobalCommerceOverlays() {
  const { isCartOpen, isCheckoutOpen } = useCart();
  return (
    <>
      {isCartOpen && <CartDrawer />}
      {isCheckoutOpen && <CheckoutModal />}
    </>
  );
}

export default AppLayout;
