import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogShippingFee } from '../../../domain/orders/checkout-pricing';
import { shippingPromotionActive, shippingPromotionPeriod } from '../../../domain/orders/shipping-promotion';
import { validateShippingPromotion } from '../../promotions/shipping-promotion';

const promotion = { enabled: true, startsOn: '2026-12-01', endsOn: '2026-12-03', revision: 1 };

test('free shipping uses inclusive Vietnamese calendar dates and existing threshold', () => {
  // Trước giờ bắt đầu (23:59:59.999 ngày 30/11 giờ VN)
  assert.equal(shippingPromotionActive(promotion, Date.parse('2026-12-01T00:00:00+07:00') - 1), false);
  assert.equal(catalogShippingFee(120000, promotion, Date.parse('2026-12-01T00:00:00+07:00') - 1), 30000);
  // Đúng 00:00:00 ngày bắt đầu
  assert.equal(catalogShippingFee(120000, promotion, Date.parse('2026-12-01T00:00:00+07:00')), 0);
  // Giữa kỳ & mili-giây cuối cùng của ngày kết thúc (23:59:59.999 ngày 03/12 giờ VN)
  assert.equal(catalogShippingFee(120000, promotion, Date.parse('2026-12-02T12:00:00+07:00')), 0);
  assert.equal(catalogShippingFee(120000, promotion, Date.parse('2026-12-03T23:59:59.999+07:00')), 0);
  // Đúng 00:00:00 ngày sau ngày kết thúc -> quay về phí thông thường
  assert.equal(catalogShippingFee(120000, promotion, Date.parse('2026-12-04T00:00:00+07:00')), 30000);
  // Ngoài chiến dịch vẫn miễn phí từ 500.000đ
  assert.equal(catalogShippingFee(500000, promotion, Date.parse('2026-12-04T00:00:00+07:00')), 0);
  // Chiến dịch bị tắt
  assert.equal(catalogShippingFee(120000, { ...promotion, enabled: false }, Date.parse('2026-12-02T12:00:00+07:00')), 30000);
  // Chiến dịch trong tương lai chưa tới ngày
  assert.equal(catalogShippingFee(120000, { ...promotion, startsOn: '2026-12-10', endsOn: '2026-12-12' }, Date.parse('2026-12-02T12:00:00+07:00')), 30000);
  // Chiến dịch 1 ngày duy nhất (01/12/2026)
  const oneDay = { enabled: true, startsOn: '2026-12-01', endsOn: '2026-12-01', revision: 1 };
  assert.equal(catalogShippingFee(120000, oneDay, Date.parse('2026-12-01T00:00:00+07:00')), 0);
  assert.equal(catalogShippingFee(120000, oneDay, Date.parse('2026-12-01T23:59:59.999+07:00')), 0);
  assert.equal(catalogShippingFee(120000, oneDay, Date.parse('2026-12-02T00:00:00+07:00')), 30000);
  assert.equal(shippingPromotionPeriod(promotion), 'Miễn phí vận chuyển từ 01/12/2026 đến hết 03/12/2026');
});

test('promotion validation accepts valid enabled/disabled payloads and rejects invalid dates or revision', () => {
  assert.deepEqual(validateShippingPromotion(promotion), promotion);
  assert.deepEqual(validateShippingPromotion({ enabled: false, startsOn: null, endsOn: null, revision: 1 }), { enabled: false, startsOn: null, endsOn: null, revision: 1 });
  assert.deepEqual(validateShippingPromotion({ enabled: false, revision: 2 }), { enabled: false, startsOn: null, endsOn: null, revision: 2 });
  assert.deepEqual(validateShippingPromotion({ enabled: true, startsOn: '2026-12-01', endsOn: '2026-12-01', revision: 1 }), { enabled: true, startsOn: '2026-12-01', endsOn: '2026-12-01', revision: 1 });
  for (const input of [
    null,
    { ...promotion, endsOn: '2026-11-30' },
    { ...promotion, startsOn: null },
    { ...promotion, endsOn: '' },
    { ...promotion, startsOn: '2026-02-30' },
    { ...promotion, startsOn: '01/12/2026' },
    { ...promotion, revision: 0 },
    { ...promotion, enabled: 'true' },
  ]) {
    assert.throws(() => validateShippingPromotion(input));
  }
});
