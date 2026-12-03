// Kiểu dữ liệu DTO cho sổ địa chỉ giao hàng 2 cấp của khách hàng.
export interface CustomerAddressData {
  id: string;
  label?: string;
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  wardName: string;
  provinceName: string;
  isDefault: boolean;
}

export interface CreateCustomerAddressInput {
  label?: string;
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  wardName: string;
  provinceName: string;
  isDefault: boolean;
}

export type DeliveryAddressInput = Pick<CreateCustomerAddressInput, 'addressLine' | 'wardName' | 'provinceName'>;
