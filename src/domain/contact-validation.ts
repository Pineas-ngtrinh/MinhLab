import { isValidPhone } from './phone';

/** Danh sách 34 tỉnh/thành phố Việt Nam theo mô hình 2 cấp (dùng cho danh sách chọn nhanh trên giao diện). */
export const VIETNAM_PROVINCES_V2: readonly string[] = [
  'Thành phố Hồ Chí Minh',
  'Thành phố Hà Nội',
  'Thành phố Đà Nẵng',
  'Thành phố Hải Phòng',
  'Thành phố Cần Thơ',
  'Thành phố Huế',
  'Tỉnh An Giang',
  'Tỉnh Bắc Ninh',
  'Tỉnh Cà Mau',
  'Tỉnh Cao Bằng',
  'Tỉnh Đắk Lắk',
  'Tỉnh Điện Biên',
  'Tỉnh Đồng Nai',
  'Tỉnh Đồng Tháp',
  'Tỉnh Gia Lai',
  'Tỉnh Hà Tĩnh',
  'Tỉnh Hưng Yên',
  'Tỉnh Khánh Hòa',
  'Tỉnh Lai Châu',
  'Tỉnh Lâm Đồng',
  'Tỉnh Lạng Sơn',
  'Tỉnh Lào Cai',
  'Tỉnh Nghệ An',
  'Tỉnh Ninh Bình',
  'Tỉnh Phú Thọ',
  'Tỉnh Quảng Ngãi',
  'Tỉnh Quảng Ninh',
  'Tỉnh Quảng Trị',
  'Tỉnh Sơn La',
  'Tỉnh Tây Ninh',
  'Tỉnh Thái Nguyên',
  'Tỉnh Thanh Hóa',
  'Tỉnh Tuyên Quang',
  'Tỉnh Vĩnh Long',
] as const;

/** Danh sách đầy đủ 63 tỉnh/thành cũ + 34 tỉnh/thành mới để giữ tương thích cho địa chỉ đã lưu trước sáp nhập. */
export const VIETNAM_PROVINCES: readonly string[] = [
  'TP Hồ Chí Minh',
  'Hà Nội',
  'Đà Nẵng',
  'Hải Phòng',
  'Cần Thơ',
  'Thành phố Huế',
  'An Giang',
  'Bà Rịa - Vũng Tàu',
  'Bắc Giang',
  'Bắc Kạn',
  'Bạc Liêu',
  'Bắc Ninh',
  'Bến Tre',
  'Bình Định',
  'Bình Dương',
  'Bình Phước',
  'Bình Thuận',
  'Cà Mau',
  'Cao Bằng',
  'Đắk Lắk',
  'Đắk Nông',
  'Điện Biên',
  'Đồng Nai',
  'Đồng Tháp',
  'Gia Lai',
  'Hà Giang',
  'Hà Nam',
  'Hà Tĩnh',
  'Hải Dương',
  'Hậu Giang',
  'Hòa Bình',
  'Hưng Yên',
  'Khánh Hòa',
  'Kiên Giang',
  'Kon Tum',
  'Lai Châu',
  'Lâm Đồng',
  'Lạng Sơn',
  'Lào Cai',
  'Long An',
  'Nam Định',
  'Nghệ An',
  'Ninh Bình',
  'Ninh Thuận',
  'Phú Thọ',
  'Phú Yên',
  'Quảng Bình',
  'Quảng Nam',
  'Quảng Ngãi',
  'Quảng Ninh',
  'Quảng Trị',
  'Sóc Trăng',
  'Sơn La',
  'Tây Ninh',
  'Thái Bình',
  'Thái Nguyên',
  'Thanh Hóa',
  'Thừa Thiên Huế',
  'Tiền Giang',
  'Trà Vinh',
  'Tuyên Quang',
  'Vĩnh Long',
  'Vĩnh Phúc',
  'Yên Bái',
] as const;

const PROVINCE_ALIASES: readonly string[] = [
  'hn',
  'hcm',
  'tphcm',
  'tp hcm',
  'sai gon',
  'sg',
  'hp',
  'dn',
  'ct',
  'hue',
  'tt hue',
  'vung tau',
  'brvt',
  'bac can',
  'dac lac',
  'dac nong',
];

function stripVietnameseAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

function normalizeProvinceKey(value: string): string {
  return stripVietnameseAccents(value)
    .replace(/[.,/_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:thanh pho|tinh|tp)\s+/u, '')
    .trim();
}

const CANONICAL_PROVINCE_MAP = new Map<string, string>(
  VIETNAM_PROVINCES_V2.map(name => [normalizeProvinceKey(name), name]),
);
for (const [alias, canonical] of [
  ['hcm', 'Thành phố Hồ Chí Minh'],
  ['tphcm', 'Thành phố Hồ Chí Minh'],
  ['tp hcm', 'Thành phố Hồ Chí Minh'],
  ['sai gon', 'Thành phố Hồ Chí Minh'],
  ['sg', 'Thành phố Hồ Chí Minh'],
  ['hn', 'Thành phố Hà Nội'],
  ['dn', 'Thành phố Đà Nẵng'],
  ['hp', 'Thành phố Hải Phòng'],
  ['ct', 'Thành phố Cần Thơ'],
  ['hue', 'Thành phố Huế'],
  ['tt hue', 'Thành phố Huế'],
  ['thua thien hue', 'Thành phố Huế'],
  ['dac lac', 'Tỉnh Đắk Lắk'],
] as const) {
  CANONICAL_PROVINCE_MAP.set(normalizeProvinceKey(alias), canonical);
}

/** Chuẩn hóa tên tỉnh/thành (vd: "TP Hồ Chí Minh", "TPHCM", "Hà Nội") về tên chuẩn 34 tỉnh/thành 2 cấp; trả null nếu là tỉnh cũ đã sáp nhập. */
export function canonicalVietnamProvince(value: string): string | null {
  const key = normalizeProvinceKey(value);
  return key ? (CANONICAL_PROVINCE_MAP.get(key) ?? null) : null;
}

const VALID_PROVINCE_KEYS = new Set<string>([
  ...VIETNAM_PROVINCES_V2.map(normalizeProvinceKey),
  ...VIETNAM_PROVINCES.map(normalizeProvinceKey),
  ...PROVINCE_ALIASES.map(normalizeProvinceKey),
]);

const URL_LIKE_PATTERN = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|xyz|shop|click|vn|info|biz)\b)/i;
const KEYBOARD_SPAM_PATTERN = /(?:asdf|qwer|zxcv|hjkl|uiop|jklm|12345678)/i;
const CONSONANT_MASH_PATTERN = /[bcdfghjklmnpqrstvwxz]{7,}/i;
const FORBIDDEN_ADDRESS_CHARS = /[<>{}[\]|\\^~`@!$%*=+]/;
const PERSON_NAME_CHARS = /^[\p{L}\s.'’-]+$/u;
const PLACE_NAME_CHARS = /^[\p{L}\d\s.,/'’-]+$/u;

function letterCount(value: string): number {
  return (value.match(/\p{L}/gu) ?? []).length;
}

function hasRepeatedSingleWordSpam(words: string[]): boolean {
  if (words.length < 2) return false;
  const normalized = words.map(word => stripVietnameseAccents(word).replace(/[^a-z0-9]/g, '')).filter(Boolean);
  return normalized.length >= 2 && new Set(normalized).size === 1;
}

function hasKeyboardOrLinkSpam(value: string): boolean {
  const plain = stripVietnameseAccents(value);
  return URL_LIKE_PATTERN.test(plain) || KEYBOARD_SPAM_PATTERN.test(plain) || CONSONANT_MASH_PATTERN.test(plain);
}

export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (!email || email.length > 255 || email.includes('..')) return false;
  return /^[^\s@]+@[^\s@.]+\.[^\s@.]{2,}$/.test(email);
}

/** Kiểm tra họ tên thật: tối thiểu 2 chữ cái, không chứa số, link hay chuỗi lặp ký tự spam. */
export function validatePersonName(value: string, label = 'Họ tên'): string | null {
  const trimmed = value.trim();
  if (!trimmed) return `Vui lòng nhập ${label.toLowerCase()}.`;
  if (trimmed.length < 2 || trimmed.length > 120) {
    return `${label} cần từ 2 đến 120 ký tự.`;
  }
  if (!PERSON_NAME_CHARS.test(trimmed) || letterCount(trimmed) < 2) {
    return `${label} chỉ gồm chữ cái và khoảng trắng, không chứa số hoặc ký tự đặc biệt.`;
  }
  const words = trimmed.split(/\s+/);
  if (/(.)\1{3,}/iu.test(trimmed) || hasRepeatedSingleWordSpam(words) || hasKeyboardOrLinkSpam(trimmed)) {
    return `${label} chưa hợp lệ. Vui lòng nhập họ tên thật để xưởng liên hệ giao hàng.`;
  }
  return null;
}

/** Chặn địa chỉ chi tiết quá ngắn, toàn số, chứa liên kết hoặc gõ spam lặp ký tự/từ. */
export function validateAddressLine(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Vui lòng nhập địa chỉ nhận hàng chi tiết.';
  if (trimmed.length < 6 || trimmed.length > 255) {
    return 'Địa chỉ chi tiết cần rõ số nhà, tên đường (từ 6 đến 255 ký tự).';
  }
  const words = trimmed.split(/\s+/);
  if (
    FORBIDDEN_ADDRESS_CHARS.test(trimmed) ||
    words.length < 2 ||
    letterCount(trimmed) < 3 ||
    /(.)\1{4,}/iu.test(trimmed) ||
    hasRepeatedSingleWordSpam(words) ||
    hasKeyboardOrLinkSpam(trimmed)
  ) {
    return 'Địa chỉ chi tiết chưa rõ ràng (cần gồm số nhà/tên đường thật, không nhập ký tự lặp hoặc đường dẫn).';
  }
  return null;
}

/** Xác thực phường/xã có chữ cái hợp lệ và không phải chuỗi spam. */
export function validateWardName(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Vui lòng chọn phường/xã nhận hàng.';
  if (trimmed.length < 2 || trimmed.length > 120) {
    return 'Phường/xã cần từ 2 đến 120 ký tự.';
  }
  const words = trimmed.split(/\s+/);
  if (
    !PLACE_NAME_CHARS.test(trimmed) ||
    letterCount(trimmed) < 2 ||
    /(.)\1{3,}/iu.test(trimmed) ||
    hasRepeatedSingleWordSpam(words) ||
    hasKeyboardOrLinkSpam(trimmed)
  ) {
    return 'Phường/xã chưa hợp lệ. Ví dụ: Phường Bến Nghé hoặc Xã Tân Xuân.';
  }
  return null;
}

/** Xác thực tỉnh/thành phố theo danh sách tỉnh/thành Việt Nam (hỗ trợ có/không dấu và tiền tố TP/Tỉnh). */
export function validateProvinceName(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Vui lòng chọn tỉnh/thành phố nhận hàng.';
  if (trimmed.length > 120 || !PLACE_NAME_CHARS.test(trimmed)) {
    return 'Tỉnh/thành phố không hợp lệ.';
  }
  if (!VALID_PROVINCE_KEYS.has(normalizeProvinceKey(trimmed))) {
    return 'Tỉnh/thành phố chưa khớp tên tỉnh/thành Việt Nam. Ví dụ: Thành phố Hồ Chí Minh, Thành phố Hà Nội, Thành phố Đà Nẵng.';
  }
  return null;
}

/** Xác thực cấu trúc tỉnh/thành cho luồng tùy chỉnh ngoài Việt Nam hoặc kiểm thử cô lập. */
export function validatePlaceName(value: string, label: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return `Vui lòng nhập ${label.toLowerCase()}.`;
  const words = trimmed.split(/\s+/);
  if (
    trimmed.length < 2 ||
    trimmed.length > 120 ||
    !PLACE_NAME_CHARS.test(trimmed) ||
    letterCount(trimmed) < 2 ||
    /(.)\1{3,}/iu.test(trimmed) ||
    hasRepeatedSingleWordSpam(words) ||
    hasKeyboardOrLinkSpam(trimmed)
  ) {
    return `${label} chưa hợp lệ.`;
  }
  return null;
}

/** Kiểm tra mật khẩu đăng ký tối thiểu 8 ký tự, không chỉ toàn khoảng trắng hoặc lặp 1 ký tự. */
export function validateAccountPassword(password: string): string | null {
  if (password.length < 8 || password.length > 128) {
    return 'Mật khẩu cần tối thiểu 8 ký tự (tối đa 128 ký tự).';
  }
  if (password.trim().length < 8) {
    return 'Mật khẩu không được chỉ gồm khoảng trắng hoặc dư khoảng trắng hai đầu.';
  }
  if (/^(.)\1+$/.test(password)) {
    return 'Mật khẩu quá đơn giản (không dùng 1 ký tự lặp lại liên tục).';
  }
  return null;
}

export function validateDeliveryAddress(address: {
  addressLine: string;
  wardName: string;
  provinceName: string;
}): string | null {
  return (
    validateAddressLine(address.addressLine) ??
    validateWardName(address.wardName) ??
    validateProvinceName(address.provinceName)
  );
}

export function validateRegistrationFields(input: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  deliveryAddress: { addressLine: string; wardName: string; provinceName: string };
}): string | null {
  return (
    validatePersonName(input.fullName, 'Họ tên') ??
    (!isValidEmail(input.email) ? 'Địa chỉ email chưa đúng định dạng. Ví dụ: ten@example.com.' : null) ??
    (!isValidPhone(input.phone) ? 'Số điện thoại Việt Nam chưa hợp lệ (gồm 10 số di động 03/05/07/08/09 hoặc +84). Ví dụ: 0901 234 567.' : null) ??
    validateDeliveryAddress(input.deliveryAddress) ??
    validateAccountPassword(input.password)
  );
}
