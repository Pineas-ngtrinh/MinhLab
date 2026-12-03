// Ghép dependency phía server cho sổ địa chỉ 2 cấp của khách hàng.
import { withTransaction } from '../lib/db';
import { PostgresAddressBookWriter, listCustomerAddresses } from '../repositories/orders/address-book.repository';
import { createCustomerAddressService } from '../services/orders/customer-addresses.service';

export const CustomerAddressService = createCustomerAddressService({
  list: listCustomerAddresses,
  create: (userId, input) => withTransaction(client =>
    new PostgresAddressBookWriter(client).create(userId, input)),
});
