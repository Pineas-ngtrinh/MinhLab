// Kiểu dữ liệu DTO cho tài khoản, phiên đăng nhập và hồ sơ người dùng.
import type { RoleCode } from '../lib/auth-roles';
import type { CreateCustomerAddressInput, CustomerAddressData, DeliveryAddressInput } from './customer-addresses';

/** Public account data; credentials and database rows never cross this boundary. */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: RoleCode;
}

export interface RegisterAccountInput {
  email: string;
  fullName: string;
  phone: string;
  password: string;
  deliveryAddress: DeliveryAddressInput;
}

export interface UpdateCustomerProfileInput {
  fullName: string;
  phone: string;
  deliveryAddress: Omit<CreateCustomerAddressInput, 'label' | 'isDefault'>;
}

export interface CustomerProfileData {
  user: AuthUser;
  deliveryAddress: CustomerAddressData;
}

export interface RegistrationResult {
  user: AuthUser;
  requiresEmailVerification: boolean;
}
