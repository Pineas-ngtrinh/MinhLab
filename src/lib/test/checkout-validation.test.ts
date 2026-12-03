// Kiểm tra thông tin giao hàng và phí vận chuyển của đơn.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { CATALOG_FREE_SHIPPING_FROM, CATALOG_SHIPPING_FEE, catalogShippingFee } from '../../domain/orders/checkout-pricing';
import rateCard from '../quote/config/rate_card.json';
import { validateCheckoutContact, type CheckoutContactValues } from '../checkout-validation';
import {
  canonicalVietnamProvince,
  validateProvinceName,
  validateWardName,
  VIETNAM_PROVINCES,
  VIETNAM_PROVINCES_V2,
} from '../../domain/contact-validation';

const valid: CheckoutContactValues = {
  fullName: 'Nguyễn Văn An', email: 'an@example.test', phone: '0901 234 567',
  recipientName: 'Nguyễn Văn An', recipientPhone: '0901 234 567',
  address: '12 Đường A', wardName: 'Phường Bến Nghé', provinceName: 'Thành phố Hồ Chí Minh',
};

test('an empty checkout reports every missing required field in Vietnamese', () => {
  const errors = validateCheckoutContact({ fullName: '', email: '', phone: '', recipientName: '', recipientPhone: '', address: '', wardName: '', provinceName: '' });
  assert.deepEqual(Object.keys(errors), ['fullName', 'email', 'phone', 'address', 'wardName', 'provinceName']);
  assert.match(errors.fullName!, /nhập họ tên người đặt/);
  assert.match(errors.email!, /nhập email/);
  assert.match(errors.phone!, /nhập số điện thoại/);
  assert.match(errors.address!, /nhập địa chỉ/);
});

test('whitespace cannot satisfy a required contact field', () => {
  const errors = validateCheckoutContact({ fullName: '  ', email: '\t', phone: '  ', recipientName: '', recipientPhone: '', address: '\n', wardName: ' ', provinceName: ' ' });
  assert.equal(Object.keys(errors).length, 6);
});

test('only missing fields are reported when the rest of the checkout is complete', () => {
  assert.deepEqual(Object.keys(validateCheckoutContact({ ...valid, phone: '', address: '' })), ['phone', 'address']);
});

test('malformed email and phone receive useful format guidance', () => {
  const errors = validateCheckoutContact({ ...valid, email: 'email-sai', phone: 'không có số' });
  assert.deepEqual(Object.keys(errors), ['email', 'phone']);
  assert.match(errors.email!, /Ví dụ: ten@example.com/);
  assert.match(errors.phone!, /Ví dụ: 0901 234 567/);
});

test('valid local and international contact values can be submitted with surrounding whitespace', () => {
  assert.deepEqual(validateCheckoutContact(valid), {});
  assert.deepEqual(validateCheckoutContact({ ...valid, fullName: ' An ', email: ' an@example.test ', phone: ' +84 901 234 567 ', address: ' 12 Đường A ' }), {});
});

test('correcting one field removes its error without hiding other missing information', () => {
  const before = { ...valid, email: 'an@', address: '' };
  assert.deepEqual(Object.keys(validateCheckoutContact(before)), ['email', 'address']);
  assert.deepEqual(Object.keys(validateCheckoutContact({ ...before, email: valid.email })), ['address']);
  assert.deepEqual(validateCheckoutContact({ ...before, email: valid.email, address: valid.address }), {});
});

test('spam names, fake phones, gibberish addresses and unknown provinces are rejected', () => {
  const spam = validateCheckoutContact({
    ...valid,
    fullName: '12345 @@@',
    phone: '0000000000',
    address: 'aaaaaaaaa',
    wardName: '12345',
    provinceName: 'Sao Hoa',
  });
  assert.deepEqual(Object.keys(spam), ['fullName', 'phone', 'address', 'wardName', 'provinceName']);

  const linkSpam = validateCheckoutContact({
    ...valid,
    address: 'https://spam.example.com/free',
    wardName: 'asdfgh',
    provinceName: 'abc xyz',
  });
  assert.deepEqual(Object.keys(linkSpam), ['address', 'wardName', 'provinceName']);

  const repeatedWords = validateCheckoutContact({
    ...valid,
    address: 'spam spam spam',
  });
  assert.deepEqual(Object.keys(repeatedWords), ['address']);
});

test('valid Vietnamese provinces with or without accents and prefixes pass validation', () => {
  for (const provinceName of ['TP Hồ Chí Minh', 'TPHCM', 'Ha Noi', 'Tỉnh Bình Dương', 'Thành phố Huế', 'Ba Ria - Vung Tau', 'Đắk Lắk']) {
    assert.deepEqual(validateCheckoutContact({ ...valid, provinceName }), {});
  }
});

test('all 34 provinces and 3,321 wards in vn-addresses-v2.json pass validation and match VIETNAM_PROVINCES_V2', () => {
  const filePath = path.resolve(process.cwd(), 'public/data/vn-addresses-v2.json');
  const dataset = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Array<{ name: string; wards: string[] }>;
  assert.equal(dataset.length, 34);
  assert.deepEqual(dataset.map(entry => entry.name), [...VIETNAM_PROVINCES_V2]);

  let totalWards = 0;
  for (const province of dataset) {
    assert.equal(validateProvinceName(province.name), null, `Province rejected: ${province.name}`);
    assert.equal(canonicalVietnamProvince(province.name), province.name);
    assert(province.wards.length > 0, `Province missing wards: ${province.name}`);
    const seen = new Set<string>();
    for (const ward of province.wards) {
      assert.equal(validateWardName(ward), null, `Ward rejected: ${province.name} -> ${ward}`);
      assert(!seen.has(ward), `Duplicate ward in ${province.name}: ${ward}`);
      seen.add(ward);
      totalWards += 1;
    }
  }
  assert.equal(totalWards, 3321);
});

test('canonicalVietnamProvince normalizes common aliases and leaves pre-merge provinces untouched', () => {
  assert.equal(canonicalVietnamProvince('TP Hồ Chí Minh'), 'Thành phố Hồ Chí Minh');
  assert.equal(canonicalVietnamProvince('TPHCM'), 'Thành phố Hồ Chí Minh');
  assert.equal(canonicalVietnamProvince('Hà Nội'), 'Thành phố Hà Nội');
  assert.equal(canonicalVietnamProvince('Thừa Thiên Huế'), 'Thành phố Huế');
  assert.equal(canonicalVietnamProvince('Đắk Lắk'), 'Tỉnh Đắk Lắk');
  assert.equal(canonicalVietnamProvince('Tỉnh Bình Dương'), null);
  assert.equal(canonicalVietnamProvince('Bà Rịa - Vũng Tàu'), null);
});

test('phí vận chuyển và ngưỡng miễn phí khớp giữa đơn hàng và bảng giá in', () => {
  // Kiểm tra cả số tiền đã chốt và hai phía của mốc miễn phí.
  assert.equal(CATALOG_SHIPPING_FEE, 30000);
  assert.equal(CATALOG_FREE_SHIPPING_FROM, 500000);
  assert.equal(rateCard.shippingFeeVnd, CATALOG_SHIPPING_FEE);
  assert.equal(rateCard.freeShippingAboveProductVnd, CATALOG_FREE_SHIPPING_FROM);
  assert.equal(catalogShippingFee(499999), 30000);
  assert.equal(catalogShippingFee(500000), 0);
  assert.equal(catalogShippingFee(500001), 0);
});

test('từ chối tên giả, số điện thoại lặp và địa chỉ giả ở đúng ô nhập', () => {
  // Mỗi lượt chỉ sửa một ô để chắc chắn lỗi thuộc đúng người đặt hoặc người nhận.
  const samples = {
    fullName: ['Nguyễn 123', 'aaaaaa'],
    recipientName: ['aaaaaa', '123456'],
    phone: ['0999999999', '0123456789'],
    recipientPhone: ['+84 999999999', '0000000000'],
    address: ['123456789', 'https://abc.example'],
    wardName: ['99999', 'aaaaaa'],
    provinceName: ['Tỉnh Sao Hỏa'],
  };
  for (const [field, values] of Object.entries(samples)) {
    for (const value of values) {
      const errors = validateCheckoutContact({ ...valid, [field]: value }, false);
      assert.deepEqual(Object.keys(errors), [field], value);
    }
  }
});

test('biểu mẫu nhận đủ 34 tỉnh hiện hành và địa chỉ theo 63 tỉnh trước sáp nhập', () => {
  // Đi qua biểu mẫu thanh toán để kiểm tra cả địa chỉ mới và địa chỉ đã lưu.
  assert.equal(VIETNAM_PROVINCES_V2.length, 34);
  // Danh sách cũ giữ cả hai tên Huế để đọc lại địa chỉ khách từng lưu.
  assert.ok(VIETNAM_PROVINCES.includes('Thừa Thiên Huế'));
  assert.ok(VIETNAM_PROVINCES.includes('Thành phố Huế'));
  for (const provinceName of [...VIETNAM_PROVINCES_V2, ...VIETNAM_PROVINCES]) {
    assert.deepEqual(validateCheckoutContact({ ...valid, provinceName }), {}, provinceName);
  }
});
