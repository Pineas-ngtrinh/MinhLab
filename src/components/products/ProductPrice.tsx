// Định dạng hiển thị giá bán và giá gạch ngang (nếu có) theo VND.
import { getDiscountPercent } from '../../lib/catalog';
import { formatVND } from '../../lib/format';

interface ProductPriceProps {
  price: number;
  originalPrice?: number;
  purchaseCount?: number;
  className?: string;
}

export function ProductPrice({ price, originalPrice, purchaseCount, className = 'text-base' }: ProductPriceProps) {
  const discount = getDiscountPercent(price, originalPrice);

  return (
    <div className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 font-mono tabular-nums ${className}`}>
      <div className="flex flex-nowrap items-baseline gap-x-1 sm:gap-x-2">
        <span className="whitespace-nowrap text-[0.92em] font-semibold tracking-tight text-[#B5D8BF]">{formatVND(price)}</span>
        {discount !== null && originalPrice !== undefined && (
          <s className="whitespace-nowrap text-[0.7em] tracking-tight text-[#A5ADB8]">
            <span className="sr-only">Giá trước ưu đãi </span>{formatVND(originalPrice)}
          </s>
        )}
      </div>
      {discount !== null && (
        <span className="whitespace-nowrap rounded bg-[#C8A261]/15 px-1.5 py-0.5 font-sans text-xs font-semibold text-[#E2C18B]">
          Giảm {discount || '<1'}%
        </span>
      )}
      {purchaseCount !== undefined && (
        <span className="basis-full font-sans text-xs text-[#A5ADB8]">{purchaseCount.toLocaleString('vi-VN')} lượt mua</span>
      )}
    </div>
  );
}
