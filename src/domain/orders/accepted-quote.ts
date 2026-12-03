// Quy tắc thuần chuyển báo giá in theo tệp đã chấp thuận thành dữ liệu tạo đơn hàng.
import type { ShippingRecipientInput } from '../../contracts/orders';

export interface AcceptedCustomQuote {
    customerId: string;
    customerName: string;
    email: string;
    phone: string;
    shippingRecipient: ShippingRecipientInput;
    quantity: number;
    unitPrice: number;
    shipping: number;
    specificationId: string;
    description: string;
    color: string;
    material: string;
}
