// Kiểm tra thông tin liên hệ, địa chỉ 2 cấp và danh sách món hàng trước khi gửi đặt đơn.
import { SITE_CONFIG } from '../config/site.config';
import { isValidPhone } from '../domain/phone';
import {
  isValidEmail,
  validateAddressLine,
  validatePersonName,
  validateProvinceName,
  validateWardName,
} from '../domain/contact-validation';

export const CHECKOUT_CONTACT_FIELDS = [
  'fullName', 'email', 'phone', 'recipientName', 'recipientPhone', 'address', 'wardName', 'provinceName',
] as const;
export type CheckoutContactField = typeof CHECKOUT_CONTACT_FIELDS[number];
export type CheckoutContactValues = Record<CheckoutContactField, string>;
export type CheckoutContactErrors = Partial<Record<CheckoutContactField, string>>;

/** Browser feedback mirrors the contact checks in parseOrderInput; server validation remains authoritative. */
export function validateCheckoutContact(values: CheckoutContactValues, recipientIsCustomer = true): CheckoutContactErrors {
  const copy = SITE_CONFIG.checkout.validation;
  const errors: CheckoutContactErrors = {};
  if (!values.fullName.trim()) errors.fullName = copy.fullName;
  else {
    const nameError = validatePersonName(values.fullName, 'Họ tên người đặt');
    if (nameError) errors.fullName = nameError;
  }
  if (!values.email.trim()) errors.email = copy.email;
  else if (!isValidEmail(values.email)) errors.email = copy.emailFormat;
  if (!values.phone.trim()) errors.phone = copy.phone;
  else if (!isValidPhone(values.phone)) errors.phone = copy.phoneFormat;
  if (!recipientIsCustomer) {
    if (!values.recipientName.trim()) errors.recipientName = copy.recipientName;
    else {
      const recipientError = validatePersonName(values.recipientName, 'Họ tên người nhận');
      if (recipientError) errors.recipientName = recipientError;
    }
    if (!values.recipientPhone.trim()) errors.recipientPhone = copy.recipientPhone;
    else if (!isValidPhone(values.recipientPhone)) errors.recipientPhone = copy.phoneFormat;
  }
  if (!values.address.trim()) errors.address = copy.address;
  else {
    const addressError = validateAddressLine(values.address);
    if (addressError) errors.address = addressError;
  }
  if (!values.wardName.trim()) errors.wardName = copy.wardName;
  else {
    const wardError = validateWardName(values.wardName);
    if (wardError) errors.wardName = wardError;
  }
  if (!values.provinceName.trim()) errors.provinceName = copy.provinceName;
  else {
    const provinceError = validateProvinceName(values.provinceName);
    if (provinceError) errors.provinceName = provinceError;
  }
  return errors;
}
