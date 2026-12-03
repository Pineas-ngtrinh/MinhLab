// Use case quản lý sổ địa chỉ giao hàng 2 cấp của khách hàng.
import type { CreateCustomerAddressInput, CustomerAddressData } from '../../contracts/customer-addresses';

export interface AddressBookRepository {
  list(userId: string): Promise<CustomerAddressData[]>;
  create(userId: string, input: CreateCustomerAddressInput): Promise<CustomerAddressData>;
}

export function createCustomerAddressService(repository: AddressBookRepository) {
  return {
    list: (userId: string) => repository.list(userId),
    create: (userId: string, input: CreateCustomerAddressInput) => repository.create(userId, input),
  };
}
