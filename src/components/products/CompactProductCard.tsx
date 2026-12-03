'use client';
// Thẻ sản phẩm gọn hiển thị ảnh, giá bán và nút mở xem chi tiết/thêm giỏ.

import Image from '../common/ProductImage';
import Link from 'next/link';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import type { ProductItem } from '../../contracts/catalog';
import { useCart } from '../../context/CartContext';
import { getProductOffer, productBadge } from '../../lib/catalog';
import { ProductPrice } from './ProductPrice';

interface CompactProductCardProps {
  product: ProductItem;
  onView?: () => void;
  priority?: boolean;
}

export function CompactProductCard({ product, onView, priority = false }: CompactProductCardProps) {
  const { addToCart } = useCart();
  const offer = getProductOffer(product);
  const quickAdd = product.inStock && product.colors.length <= 1;
  const viewLabel = product.inStock ? 'Chọn phiên bản' : 'Xem chi tiết';
  const href = `/bo-suu-tap?product=${encodeURIComponent(product.id)}`;
  const imageClass = 'relative block aspect-square w-full overflow-hidden bg-[#090D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C8A261]';
  const actionClass = 'mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-[#35414E] px-2 py-1 text-xs font-semibold text-[#F4F1EA] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] sm:text-sm';
  const viewAction = (
    <>
      {viewLabel}
      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    </>
  );
  const image = (
    <Image src={product.image} alt={product.title} fill priority={priority}
      sizes="(max-width: 359px) 100vw, (max-width: 1023px) 50vw, (max-width: 1152px) 33vw, 360px" className="object-contain p-2 transition-transform duration-200 motion-safe:group-hover:scale-105" />
  );

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#27313C] bg-[#141A21] text-left">
      {onView ? (
        <button type="button" onClick={onView} aria-label={`Xem chi tiết ${product.title}`} className={imageClass}>{image}</button>
      ) : (
        <Link href={href} aria-label={`Xem chi tiết ${product.title}`} className={imageClass}>{image}</Link>
      )}
      <div className="flex flex-1 flex-col p-2 sm:p-4">
        <h3 className="mb-2 line-clamp-2 break-words text-sm font-semibold leading-5 text-[#F4F1EA] sm:text-base">
          {product.title}
        </h3>
        <div className="mt-auto">
          <p className={product.inStock && !product.madeToOrder ? 'text-xs text-[#A9CAA9]' : 'text-xs text-[#A5ADB8]'}>
            {productBadge(product)}
          </p>
          <ProductPrice
            price={offer?.price ?? product.price}
            originalPrice={offer?.originalPrice}
            purchaseCount={product.purchaseCount}
            className="mt-1 text-[13px] sm:text-lg"
          />
        </div>
        {quickAdd ? (
          <button type="button" onClick={() => addToCart(product, 1, product.colors[0]?.name)}
            aria-label={`Thêm ${product.title} vào giỏ hàng`} className={actionClass}>
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Thêm vào giỏ
          </button>
        ) : onView ? (
          <button type="button" onClick={onView} aria-label={`${viewLabel} ${product.title}`} className={actionClass}>
            {viewAction}
          </button>
        ) : (
          <Link href={href} aria-label={`${viewLabel} ${product.title}`} className={actionClass}>
            {viewAction}
          </Link>
        )}
      </div>
    </article>
  );
}
