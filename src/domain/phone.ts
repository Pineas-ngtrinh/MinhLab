/**
 * Xác thực số điện thoại liên hệ Việt Nam (di động 10 số 03/05/07/08/09, cố định 11 số 02, hoặc +84)
 * và số quốc tế bắt đầu bằng dấu +, đồng thời chặn số ảo lặp ký tự liên tục (vd: 0000000000, 0999999999).
 */
export function isValidPhone(value: string): boolean {
  const phone = value.trim();
  if (phone.length > 20 || !/^\+?[0-9 ()-]+$/.test(phone)) return false;

  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return false;
  // Chặn chuỗi chỉ lặp 1 chữ số hoặc lặp 8 chữ số liên tiếp (0000000000, 0999999999)
  if (/^(\d)\1+$/.test(digits) || /(\d)\1{7,}/.test(digits)) return false;

  if (phone.startsWith('+')) {
    if (digits.startsWith('84')) {
      return /^84(?:[35789]\d{8}|2\d{9})$/.test(digits);
    }
    return digits.length >= 8 && digits.length <= 15;
  }

  if (digits.startsWith('0')) {
    return /^0(?:[35789]\d{8}|2\d{9})$/.test(digits);
  }

  if (digits.startsWith('84')) {
    return /^84(?:[35789]\d{8}|2\d{9})$/.test(digits);
  }

  return false;
}
