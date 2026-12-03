'use client';
// Lưới trưng bày sản phẩm có bộ lọc danh mục và mở modal chi tiết.

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { ProductDetailModal } from './ProductDetailModal';
import { CatalogNotice } from './CatalogNotice';
import { CompactProductCard } from './CompactProductCard';
import type { CatalogData, ProductItem } from '../../contracts/catalog';
import { getProductOffer } from '../../lib/catalog';

const ALL_FILTER = '@all';
const OFFER_FILTER = '@offers';

function searchKey(value: string) {
  return value.toLocaleLowerCase('vi-VN').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
}

export function ProductGallery({ products, categories }: CatalogData) {
  const [activeFilter, setActiveFilter] = useState(ALL_FILTER);
  const [search, setSearch] = useState('');

  // Sản phẩm đang mở trong Modal chi tiết (Quick View / Spec Sheet)
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);

  useEffect(() => {
    const productId = new URLSearchParams(window.location.search).get('product');
    if (!productId) return;

    const product = products.find((item) => item.id === productId);
    if (product) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Synchronizes browser, WebGL or remote API state after mount; keep SSR hydration deterministic.
      setSelectedProduct(product);
    }
  }, [products]);

  const offers = products.filter((product) => getProductOffer(product));
  const filters = [{ slug: ALL_FILTER, name: 'Tất cả' }, ...categories];
  if (offers.length > 0 && offers.length < products.length) {
    filters.push({ slug: OFFER_FILTER, name: 'Ưu đãi' });
  }
  const currentFilter = filters.some(({ slug }) => slug === activeFilter) ? activeFilter : ALL_FILTER;
  const selectedCategory = categories.find(({ slug }) => slug === currentFilter);
  const categoryProducts = currentFilter === ALL_FILTER
    ? products
    : currentFilter === OFFER_FILTER
      ? offers
      : products.filter((product) => product.categorySlug === currentFilter);
  const terms = searchKey(search).split(/\s+/).filter(Boolean);
  const filteredProducts = !terms.length ? categoryProducts : categoryProducts.filter((product) => {
    const searchable = searchKey(`${product.title} ${product.code} ${product.category}`);
    return terms.every((term) => searchable.includes(term));
  });

  // Mở modal xem chi tiết sản phẩm
  const handleOpenDetail = (product: ProductItem) => {
    setSelectedProduct(product);
  };

  const handleCloseDetail = useCallback(() => {
    setSelectedProduct(null);

    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.has('product')) {
      currentUrl.searchParams.delete('product');
      window.history.replaceState(
        window.history.state,
        '',
        `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
      );
    }
  }, []);

  return (
    <section id="bo-suu-tap" aria-labelledby="collection-results" className="scroll-mt-24">
      <h2 id="collection-results" className="sr-only">Danh sách sản phẩm</h2>
      {(products.length > 0 || categories.length > 0) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:mb-5">
          <div className="relative min-w-0 flex-[1_0_100%] sm:flex-[1_1_14rem] sm:max-w-sm">
            <label htmlFor="collection-search" className="sr-only">Tìm sản phẩm</label>
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5ADB8]" />
            <input id="collection-search" type="search" value={search} maxLength={120}
              placeholder="Tìm tên hoặc mã sản phẩm"
              onChange={(event) => setSearch(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#27313C] bg-[#141A21] pl-9 pr-3 text-base text-[#F4F1EA] placeholder:text-[#A5ADB8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EB4037] sm:text-sm"
            />
          </div>
          {filters.length > 1 && (
            <>
              <div className="relative min-w-0 flex-1 sm:hidden">
                <label htmlFor="collection-category" className="sr-only">Danh mục sản phẩm</label>
                <select
                  id="collection-category"
                  value={currentFilter}
                  onChange={(event) => setActiveFilter(event.target.value)}
                  className="min-h-11 w-full appearance-none rounded-lg border border-[#27313C] bg-[#141A21] pl-3 pr-9 text-sm text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]"
                >
                  {filters.map(({ slug, name }) => (
                    <option key={slug} value={slug}>{name}</option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5ADB8]" />
              </div>
              <div role="group" aria-label="Danh mục sản phẩm" className="hidden min-w-0 flex-1 flex-wrap gap-2 sm:flex">
                {filters.map(({ slug, name }) => (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => setActiveFilter(slug)}
                    aria-pressed={currentFilter === slug}
                    className="min-h-11 rounded-lg border border-[#27313C] px-4 py-2 text-left text-sm text-[#A5ADB8] transition-colors hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] aria-pressed:border-[#C8A261]/50 aria-pressed:bg-[#C8A261]/10 aria-pressed:text-[#E2C18B]"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </>
          )}
          <p aria-live="polite" className="shrink-0 text-sm text-[#A5ADB8]">{filteredProducts.length} sản phẩm</p>
        </div>
      )}

      {!products.length && !selectedCategory ? (
        <CatalogNotice state="empty" />
      ) : !filteredProducts.length ? (
        <div className="rounded-lg border border-[#27313C] px-4 py-8 text-center sm:py-10">
          <p className="text-[#F4F1EA]">{selectedCategory && !categoryProducts.length
            ? 'Danh mục này chưa có sản phẩm.'
            : 'Không tìm thấy sản phẩm phù hợp.'}</p>
          <button type="button" onClick={() => { setSearch(''); setActiveFilter(ALL_FILTER); }}
            className="mt-3 min-h-11 rounded-md px-3 text-sm text-[#FF8179] hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EB4037]">
            Xem tất cả sản phẩm
          </button>
        </div>
      ) : (
        <div id="collection-list" className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {filteredProducts.map((product, index) => (
            <CompactProductCard
              key={product.id}
              product={product}
              priority={index < 2}
              onView={() => handleOpenDetail(product)}
            />
          ))}
        </div>
      )}

      {selectedProduct && <ProductDetailModal key={selectedProduct.id} product={selectedProduct} onClose={handleCloseDetail} />}
    </section>
  );
}
