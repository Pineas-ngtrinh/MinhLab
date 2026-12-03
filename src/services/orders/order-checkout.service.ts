import { catalogShippingFee, validOrderAmount, validUnitPrice } from '../../domain/orders/checkout-pricing';
import { AppError } from '../../lib/errors';
import type { CreateOrderInput } from '../../contracts/orders';
import type { CheckoutResult } from '../../domain/orders/order';
import type { OrderDependencies, PricedOrderItem } from './order.ports';
import { checkoutHashes, recoverCheckout, createTrackingAccess } from './checkout-idempotency';

// Kiểm tra người nhận và giỏ hàng trước khi khóa dữ liệu để đặt đơn.
function validateCatalogCheckout(input: CreateOrderInput): void {
  if (!input.customerName?.trim() || !input.customerEmail?.trim() || !input.customerPhone?.trim() ||
    !(input.shippingRecipient?.addressLine ?? input.shippingAddress)?.trim()) {
    throw new AppError('Thiếu thông tin người đặt hoặc địa chỉ giao hàng.');
  }
  if (input.shippingRecipient && (!input.shippingRecipient.name.trim() || !input.shippingRecipient.phone.trim() ||
    !input.shippingRecipient.wardName?.trim() || !input.shippingRecipient.provinceName?.trim())) {
    throw new AppError('Thiếu tên, điện thoại hoặc địa chỉ hành chính của người nhận.');
  }
  if (!Array.isArray(input.items) || input.items.length === 0) throw new AppError('Giỏ hàng trống. Không thể tạo đơn.');
  if (input.items.some((item) => !Number.isInteger(item.quantity) || item.quantity < 1)) {
    throw new AppError('Số lượng sản phẩm không hợp lệ.');
  }
  if (input.items.some((item) => item.itemType !== 'READY_PRODUCT' && item.itemType !== 'CUSTOM_PRINT')) {
    throw new AppError('Loại sản phẩm trong đơn hàng không hợp lệ.');
  }
  if (input.items.some((item) => item.itemType === 'READY_PRODUCT' && item.printSpecificationId)) {
    throw new AppError('Sản phẩm có sẵn không được kèm thông số in theo yêu cầu.');
  }
  if (input.items.some((item) => item.itemType === 'CUSTOM_PRINT' && (item.productId || item.productVariantId))) {
    throw new AppError('Sản phẩm in theo yêu cầu không được kèm mã sản phẩm hoặc biến thể có sẵn.');
  }
  if (input.paymentMethod !== 'VIETQR') throw new AppError('Hiện chỉ hỗ trợ thanh toán bằng QR cá nhân VietQR.');

  if (input.items.some((item) => item.itemType === 'CUSTOM_PRINT')) {
    throw new AppError('Hãy chấp thuận toàn bộ báo giá tại trang yêu cầu in để tạo đúng một đơn; không checkout từng thông số riêng.');
  }
  if (input.items.some((item) => item.itemType === 'READY_PRODUCT' && !item.productId)) {
    throw new AppError('Không xác định được sản phẩm trong đơn hàng.');
  }
}

// Đơn cửa hàng và khoản chờ VietQR được lưu cùng nhau. Nếu một bước lỗi, cả hai đều được hoàn tác.
export function createCheckout(dependencies: OrderDependencies) {
  return async function createOrder(
    input: CreateOrderInput,
    authenticatedCustomerId?: string,
    idempotencyKey?: string,
  ): Promise<CheckoutResult> {
    if (!authenticatedCustomerId?.trim()) {
      throw new AppError('Vui lòng đăng nhập hoặc đăng ký tài khoản để đặt hàng.', 401);
    }
    validateCatalogCheckout(input);
    // Khi trình duyệt gửi lại cùng yêu cầu, có thể trả về đơn đã tạo từ lần trước.
    const hashes = idempotencyKey !== undefined ? checkoutHashes(idempotencyKey, input, authenticatedCustomerId) : null;
    return dependencies.transaction(async ({orders, notifications}) => {
      if (hashes) {
        const recovered = await recoverCheckout(orders, hashes);
        if (recovered) return recovered;
      }
      const destination = dependencies.paymentDestination();
      if (!destination) throw new AppError('Thanh toán VietQR chưa sẵn sàng. Vui lòng liên hệ xưởng.', 503);
      // Đọc giá đang bán từ PostgreSQL để server tự tính số tiền của đơn.
      const pricedItems: PricedOrderItem[] = await Promise.all(input.items.map(async item => {
        const variant = await orders.findVariant(item.productId ?? '', item.color, dependencies.requirePublishedCatalog(), item.productVariantId);
        if (!variant) throw new AppError(`Không tìm thấy mẫu “${item.itemName}” đang được bán.`);
        return {...item, itemName: variant.name, unitPrice: variant.price,
          productVariantId: variant.id, skuSnapshot: variant.sku, color: variant.color, material: variant.material,
          productionMode: variant.productionMode};
      }));
      if (pricedItems.some(item => !validUnitPrice(item.unitPrice))) {
        throw new AppError('Đơn giá cần là số nguyên VND trong giới hạn thanh toán. Vui lòng liên hệ xưởng.');
      }
      // Dùng ưu đãi vận chuyển đang có hiệu lực tại thời điểm đặt hàng.
      const subtotal = pricedItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const placedAt = new Date();
      const shippingFee = catalogShippingFee(subtotal, await orders.shippingPromotion(), placedAt.getTime());
      const grandTotal = subtotal + shippingFee;
      if (!validOrderAmount(subtotal) || !validOrderAmount(grandTotal)) throw new AppError('Tổng đơn vượt giới hạn thanh toán. Vui lòng liên hệ xưởng.');
      const order = await orders.createOrder({customerId: authenticatedCustomerId,
        customer: input, status: 'PENDING_PAYMENT', timing: 'PREPAID',
        subtotal, shippingFee, grandTotal, requiredDepositAmount: grandTotal,
        placedAt: placedAt.toISOString()});
      if (hashes) await orders.saveCheckoutHashes(order.id, hashes.key, hashes.request);
      const trackingToken = await createTrackingAccess(orders, order.id);
      // Các giỏ mua chung mẫu khóa tồn kho theo cùng thứ tự để tránh giữ khóa chéo.
      const indexed = pricedItems.map((item, index) => ({ item, index }));
      indexed.sort((a, b) =>
        (a.item.productionMode === 'IN_STOCK' ? 0 : 1) - (b.item.productionMode === 'IN_STOCK' ? 0 : 1) ||
        (a.item.productVariantId ?? '').localeCompare(b.item.productVariantId ?? '') ||
        a.index - b.index,
      );
      const items = new Array<Awaited<ReturnType<typeof orders.addItem>>>(pricedItems.length);
      for (const { item, index } of indexed) items[index] = await orders.addItem(order.id, item);
      // Lưu thông báo vào hàng đợi để gửi sau khi đơn đã được lưu thành công.
      await orders.recordOrderHistory(order.id, null, order.orderStatus, null, 'Đơn hàng được tạo');
      const payment = await orders.createPrepayment(order, destination);
      await notifications.storeOrderCreated({
        orderNumber: order.orderNumber,
        grandTotal,
        paymentMethod: input.paymentMethod,
      });
      return {order, items, payment, trackingToken};
    });
  };
}
