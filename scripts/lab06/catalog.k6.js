// Chạy từ Mac: k6 run -e BASE_URL=https://ten-mien-lab -e PROFILE=smoke scripts/lab06/catalog.k6.js
// Đo trước/sau với cùng bộ dữ liệu và số EC2: dùng PROFILE=compare cho cả hai lượt.
// Khi ASG đã có chính sách mở rộng, dùng PROFILE=scale và đối chiếu với ASG Activity.
import http from 'k6/http';
import { check } from 'k6';

const baseUrl = (__ENV.BASE_URL || '').replace(/\/+$/, '');
if (!/^https?:\/\/[^/\s?#]+$/.test(baseUrl)) {
  throw new Error('BASE_URL cần là địa chỉ gốc của MinhLab, ví dụ http://localhost:3000');
}

const profile = __ENV.PROFILE || 'smoke';
const profiles = {
  smoke: { executor: 'shared-iterations', vus: 1, iterations: 3, maxDuration: '30s' },
  compare: {
    executor: 'constant-arrival-rate', rate: 4, timeUnit: '1s', duration: '2m',
    preAllocatedVUs: 4, maxVUs: 16,
  },
  scale: {
    executor: 'ramping-arrival-rate', startRate: 1, timeUnit: '1s',
    preAllocatedVUs: 8, maxVUs: 32,
    stages: [
      { target: 1, duration: '1m' },
      { target: 8, duration: '1m' },
      { target: 8, duration: '8m' },
      { target: 1, duration: '1m' },
    ],
  },
};

if (!Object.prototype.hasOwnProperty.call(profiles, profile)) {
  throw new Error('PROFILE phải là smoke, compare hoặc scale');
}

export const options = {
  scenarios: { catalog: profiles[profile] },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'max'],
  thresholds: { checks: ['rate==1'], http_req_failed: ['rate==0'] },
};

export function setup() {
  const response = http.get(baseUrl + '/api/health', { timeout: '5s' });
  if (response.status !== 200 || response.json('database') !== 'up') {
    throw new Error('Hãy kiểm tra /api/health và kết nối PostgreSQL trước khi đo.');
  }
}

export default function () {
  const response = http.get(baseUrl + '/api/catalog', { timeout: '5s' });
  check(response, {
    'MinhLab trả catalogue hợp lệ': (result) => {
      if (result.status !== 200) return false;
      try {
        const body = result.json();
        return body.success === true && Array.isArray(body.data.products) && Array.isArray(body.data.categories);
      } catch {
        return false;
      }
    },
  });
}
