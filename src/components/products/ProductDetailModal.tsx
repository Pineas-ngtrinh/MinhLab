'use client';
// Hộp thoại chi tiết sản phẩm: chọn biến thể màu sắc, số lượng và thêm vào giỏ hàng.

import React, { useState } from 'react';
import { ModalDialog } from '../common/ModalDialog';
import { ProductPrice } from './ProductPrice';
import { QuantityControl } from '../common/QuantityControl';
import Image from '../common/ProductImage';
import type { ProductItem } from '../../contracts/catalog';
import { getProductOffer, productAvailability, selectProductVariant } from '../../lib/catalog';
import { useCart } from '../../context/CartContext';
import { formatVND } from '../../lib/format';
import { X, ShoppingBag, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';

interface ProductDetailModalProps {
  product: ProductItem;
  onClose: () => void;
}

export function ProductDetailModal({ product, onClose: handleCloseDetail }: ProductDetailModalProps) {
  const { addToCart, openCheckout } = useCart();
  const [modalImgIdx, setModalImgIdx] = useState(0);
  const [selectedColor, setSelectedColor] = useState(() => getProductOffer(product)?.name ?? product.colors[0]?.name ?? '');
  const [quantity, setQuantity] = useState(1);
  const selectedProduct = selectProductVariant(product, selectedColor) ?? product;
  const currentGallery = selectedProduct.gallery?.length ? selectedProduct.gallery : [selectedProduct.image];
  const galleryCount = currentGallery.length;
  const { description, longDescription } = selectedProduct;
  const availability = productAvailability(selectedProduct);
  const availabilityClass = selectedProduct.inStock && !selectedProduct.madeToOrder
    ? 'text-[#A9CAA9]'
    : 'text-[#A5ADB8]';
  const specs = [
    { label: 'Vật liệu', value: selectedProduct.material },
    { label: 'Độ dày lớp in', value: selectedProduct.layerHeight },
    { label: 'Kích thước', value: selectedProduct.dimensions },
    { label: 'Trọng lượng', value: selectedProduct.weight },
    { label: 'Thời gian hoàn thiện', value: selectedProduct.printTime },
  ].filter((spec) => spec.value);

  // Escape và khóa cuộn do ModalDialog quản lý; tại đây chỉ xử lý đổi ảnh.
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        setModalImgIdx((prev) => (prev > 0 ? prev - 1 : galleryCount - 1));
      } else if (e.key === 'ArrowRight') {
        setModalImgIdx((prev) => (prev < galleryCount - 1 ? prev + 1 : 0));
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [galleryCount]);

  return (
    <ModalDialog title={`Chi tiết sản phẩm ${selectedProduct.title}`} onDismiss={handleCloseDetail}
      testId="product-spec-modal" className="items-end p-0 sm:items-center sm:p-6">
          {/* Hộp nội dung Modal Spec Sheet */}
          <div
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="relative z-10 flex max-h-[calc(100dvh-0.5rem)] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl rounded-b-none border border-[#27313C] bg-[#141A21] text-[#F4F1EA] shadow-2xl cursor-default sm:max-h-[calc(100dvh-3rem)] sm:rounded-2xl"
          >

            {/* Thanh đóng ghim trên mobile để luôn thoát được khi cuộn nội dung */}
            <div className="relative z-30 flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-[#27313C]/60 bg-[#141A21] px-4 lg:absolute lg:right-4 lg:top-4 lg:min-h-0 lg:border-0 lg:bg-transparent lg:p-0">
              <h3 className="line-clamp-2 min-w-0 break-words text-base font-semibold leading-snug text-[#F4F1EA] lg:hidden">
                {selectedProduct.title}
              </h3>
              <button
                type="button"
                onClick={handleCloseDetail}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#27313C] bg-[#0F141A] text-[#A5ADB8] transition-colors hover:bg-[#1A222C] hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
                aria-label="Đóng chi tiết sản phẩm"
                title="Đóng chi tiết sản phẩm"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 items-start overflow-y-auto overscroll-contain lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,0.92fr)]">
            <div className="min-w-0 space-y-4 p-3 sm:p-5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1 pt-1 text-left lg:hidden">
              <p className={`text-xs ${availabilityClass}`}>{availability}</p>
              <ProductPrice price={selectedProduct.price} purchaseCount={selectedProduct.purchaseCount}
                originalPrice={selectedProduct.inStock ? selectedProduct.originalPrice : undefined} />
            </div>
            {/* Ảnh Sản Phẩm & Gallery */}
            {(() => {
              const activeImg = currentGallery[modalImgIdx] || selectedProduct.image;

              return (
                <div className="space-y-3.5">
                  {/* Ô Trưng Bày Ảnh Độc Bản (Studio Display Stage) */}
                  <div className="relative mx-auto aspect-[4/3] w-full max-h-[55vh] lg:max-h-[min(62vh,560px)] rounded-xl overflow-hidden bg-[#07090D] border border-white/[0.08] flex items-center justify-center group/img">
                    <div className="relative z-10 w-full h-full flex items-center justify-center">
                      <Image
                        src={activeImg}
                        alt={selectedProduct.title}
                        fill
                        priority
                        sizes="(max-width: 1023px) 100vw, 55vw"
                        className="object-contain p-1 sm:p-2"
                      />
                    </div>
                    {galleryCount > 1 && (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-0">
                        <Image
                          src={currentGallery[(modalImgIdx + 1) % galleryCount]}
                          alt=""
                          fill
                          loading="eager"
                          fetchPriority="low"
                          sizes="(max-width: 1023px) 100vw, 55vw"
                          className="object-contain"
                        />
                      </div>
                    )}

                    {/* Nút Xem Phóng To Full Resolution góc trên phải */}
                    <a
                      href={activeImg}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="absolute top-3.5 right-3.5 z-20 p-2 rounded-lg bg-[#08090C]/80 hover:bg-[#EB4037] text-white/80 hover:text-white border border-white/[0.1] hover:border-[#EB4037] backdrop-blur-md transition-all duration-200 shadow-lg min-h-11 min-w-11 flex items-center justify-center"
                      title="Mở ảnh gốc độ phân giải cao"
                      aria-label="Mở ảnh gốc độ phân giải cao"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </a>

                    {/* Nút Điều hướng ảnh Trước / Sau (Next / Prev) */}
                    {currentGallery.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setModalImgIdx((prev) => (prev > 0 ? prev - 1 : currentGallery.length - 1));
                          }}
                          className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-[#08090C]/85 hover:bg-[#EB4037] text-white border border-white/[0.12] hover:border-[#EB4037] flex items-center justify-center backdrop-blur-md opacity-85 hover:opacity-100 sm:opacity-75 sm:hover:opacity-100 hover:scale-105 transition-all duration-200 active:scale-90 shadow-xl"
                          aria-label="Xem ảnh trước"
                          title="Ảnh trước"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setModalImgIdx((prev) => (prev < currentGallery.length - 1 ? prev + 1 : 0));
                          }}
                          className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-[#08090C]/85 hover:bg-[#EB4037] text-white border border-white/[0.12] hover:border-[#EB4037] flex items-center justify-center backdrop-blur-md opacity-85 hover:opacity-100 sm:opacity-75 sm:hover:opacity-100 hover:scale-105 transition-all duration-200 active:scale-90 shadow-xl"
                          aria-label="Xem ảnh kế tiếp"
                          title="Ảnh kế tiếp"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>

                        {/* Chỉ số ảnh (Badge đếm số góc) góc dưới phải */}
                        <div className="absolute bottom-3 right-3 z-20 px-2.5 py-1 rounded-full bg-[#08090C]/85 backdrop-blur-md border border-white/[0.1] text-[11px] font-mono text-white/90 shadow-lg pointer-events-none">
                          {modalImgIdx + 1} / {currentGallery.length}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Thanh chọn nhanh góc chụp (Gallery Strip) */}
                  {currentGallery.length > 1 && (
                    <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-1">
                      {currentGallery.map((img, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setModalImgIdx(idx)}
                          className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 border-2 transition-all duration-200 active:scale-95 bg-[#090D12] ${
                            modalImgIdx === idx
                              ? 'border-[#EB4037] ring-1 ring-[#EB4037]'
                              : 'border-white/10 opacity-70 hover:opacity-100 hover:border-white/30'
                          }`}
                          title={`Xem góc ảnh ${idx + 1}`}
                          aria-label={`Xem góc ảnh ${idx + 1}`}
                        >
                          <Image
                            src={img}
                            alt={`${selectedProduct.title} - Góc ${idx + 1}`}
                            fill
                            loading="eager"
                            fetchPriority="low"
                            sizes="64px"
                            className="object-contain p-1"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            </div>

            <div className="min-w-0 space-y-4 p-4 pt-1 sm:p-5 lg:pl-2">
            {/* Tiêu Đề & Giá */}
            <div className="hidden space-y-1.5 pr-14 text-left lg:block">
              <p className={`text-sm ${availabilityClass}`}>{availability}</p>
              <h3 id="product-detail-title" className="text-2xl sm:text-3xl font-bold leading-tight text-[#F4F1EA]">
                {selectedProduct.title}
              </h3>

              <ProductPrice price={selectedProduct.price} purchaseCount={selectedProduct.purchaseCount}
                originalPrice={selectedProduct.inStock ? selectedProduct.originalPrice : undefined}
                className="pt-1 text-2xl" />
            </div>

            {/* Tùy Chọn Phối Màu */}
            {selectedProduct.colors && selectedProduct.colors.length > 0 && (
              <div className="space-y-2 text-left">
                <p id="product-variant-label" className="text-sm font-medium text-[#F4F1EA]">Phiên bản</p>
                <div role="group" aria-labelledby="product-variant-label" className="flex flex-wrap gap-2">
                  {selectedProduct.colors.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setSelectedColor(c.name)}
                      aria-pressed={selectedColor === c.name}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-mono transition-all min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] ${
                        selectedColor === c.name
                          ? 'border-[#EB4037] bg-[#EB4037]/15 text-[#F4F1EA]'
                          : 'border-[#27313C] bg-[#0F141A] text-[#A5ADB8] hover:text-[#F4F1EA]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {description && longDescription && description !== longDescription ? (
              <details className="group text-left">
                <summary className="cursor-pointer list-none rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] [&::-webkit-details-marker]:hidden">
                  <span className="block leading-relaxed text-[#B4BBC4] group-open:hidden">{description}</span>
                  <span className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-[#F4F1EA]">
                    <span className="group-open:hidden">Đọc mô tả đầy đủ</span>
                    <span className="hidden group-open:inline">Thu gọn mô tả</span>
                    <ChevronDown aria-hidden="true" className="h-4 w-4 text-[#A5ADB8] group-open:rotate-180" />
                  </span>
                </summary>
                <p className="leading-relaxed text-[#B4BBC4]">{longDescription}</p>
              </details>
            ) : (
              <p className="text-left leading-relaxed text-[#B4BBC4]">{longDescription || description}</p>
            )}

            {specs.length > 0 && (
              <details className="group rounded-lg border border-[#27313C] px-3 text-left">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-sm font-medium text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] [&::-webkit-details-marker]:hidden">
                  Thông số chế tác
                  <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-[#A5ADB8] group-open:rotate-180" />
                </summary>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[#27313C] py-3 text-sm leading-snug">
                  {specs.map(({ label, value }) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-xs text-[#A5ADB8]">{label}</dt>
                      <dd className="mt-1 break-words text-[#F4F1EA]">{value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}

            </div>
            </div>

            <div className="z-30 flex shrink-0 flex-col gap-3 border-t border-[#27313C] bg-[#141A21] px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:pb-3">
              <div className="flex items-center justify-between gap-3 sm:justify-start">
                <span className="text-sm text-[#A5ADB8]">Số lượng</span>
                <QuantityControl value={quantity} onChange={setQuantity} label={selectedProduct.title} disabled={!selectedProduct.inStock} />
              </div>
              <div className="flex gap-2">
              <button
                type="button"
                disabled={!selectedProduct.inStock}
                onClick={() => {
                  if (addToCart(selectedProduct, quantity, selectedColor)) handleCloseDetail();
                }}
                className="disabled:opacity-40 disabled:cursor-not-allowed inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#27313C] bg-[#0F141A] px-2 text-sm font-medium text-[#F4F1EA] transition-colors hover:bg-[#1A222C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] sm:flex-none sm:px-4"
                aria-label={`Thêm ${selectedProduct.title} vào giỏ hàng`}
              >
                <ShoppingBag className="h-4 w-4 shrink-0 text-[#A5ADB8]" />
                <span className="sm:hidden">Thêm giỏ</span>
                <span className="hidden sm:inline">Thêm vào giỏ hàng</span>
              </button>
              <button
                type="button"
                disabled={!selectedProduct.inStock}
                onClick={() => {
                  const prod = selectedProduct;
                  const col = selectedColor;
                  handleCloseDetail();
                  openCheckout({ product: prod, selectedColor: col, quantity });
                }}
                className="disabled:opacity-40 disabled:cursor-not-allowed inline-flex min-h-12 flex-[1.2] items-center justify-center gap-1.5 rounded-lg bg-[#EB4037] px-2 text-sm font-semibold text-white transition-colors hover:bg-[#FF5147] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] sm:flex-none sm:px-4"
              >
                <span className="flex min-w-0 flex-col items-start leading-tight">
                  <span>{!selectedProduct.inStock ? 'Tạm hết hàng' : selectedProduct.madeToOrder ? 'Đặt trước' : 'Mua ngay'}</span>
                  <span className="whitespace-nowrap text-[11px] font-medium opacity-90 sm:hidden">{formatVND(selectedProduct.price * quantity)}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
              </div>
            </div>
          </div>
    </ModalDialog>
  );
}
