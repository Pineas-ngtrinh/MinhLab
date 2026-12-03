// Quy tắc kiểm tra chữ ký nhị phân (magic bytes), định dạng và dung lượng ảnh tải lên.
export type StandardImageFormat = 'jpg' | 'png' | 'webp';
export type StandardImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';
export type SupportedImageFormat = StandardImageFormat | 'heic' | 'heif';
export type SupportedImageMimeType = StandardImageMimeType | 'image/heic' | 'image/heif';
export interface ValidatedImage {
  format: SupportedImageFormat;
  mimeType: SupportedImageMimeType;
  originalFilename: string;
}
export interface StandardValidatedImage extends Omit<ValidatedImage, 'format' | 'mimeType'> {
  format: StandardImageFormat;
  mimeType: StandardImageMimeType;
}
export type ImageValidationFailure = 'EMPTY' | 'TOO_LARGE' | 'UNSUPPORTED_MIME' | 'SIGNATURE_MISMATCH' | 'INVALID_FILENAME';
export type ImageValidationResult =
  | { valid: true; image: ValidatedImage }
  | { valid: false; reason: ImageValidationFailure };
export type StandardImageValidationResult =
  | { valid: true; image: StandardValidatedImage }
  | { valid: false; reason: ImageValidationFailure };

const ACCEPTED_TYPES = new Set<StandardImageMimeType>(['image/jpeg', 'image/png', 'image/webp']);
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs']);

function inspectHeifFormat(bytes: Uint8Array, declaredMimeType: string): 'heic' | 'heif' | null {
  if (
    bytes.byteLength < 16 ||
    bytes[4] !== 0x66 || bytes[5] !== 0x74 || bytes[6] !== 0x79 || bytes[7] !== 0x70
  ) return null;

  const boxSize = bytes[0] * 0x1000000 + bytes[1] * 0x10000 + bytes[2] * 0x100 + bytes[3];
  if (boxSize < 16 || boxSize > bytes.byteLength || (boxSize - 16) % 4 !== 0) return null;

  const brands = new Set<string>();
  const brandOffsets = [8];
  for (let offset = 16; offset < boxSize; offset += 4) brandOffsets.push(offset);
  for (const offset of brandOffsets) {
    brands.add(String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]));
  }
  const hasHeicBrand = [...brands].some((brand) => HEIC_BRANDS.has(brand));
  const hasHeifBrand = brands.has('mif1');
  if (declaredMimeType === 'image/heic' && hasHeicBrand) return 'heic';
  if (declaredMimeType === 'image/heif' && (hasHeicBrand || hasHeifBrand)) {
    return hasHeicBrand ? 'heic' : 'heif';
  }
  return null;
}

export function inspectSupportedImage(
  bytes: Uint8Array,
  declaredMimeType: string,
  filename: string,
  maxBytes: number,
): StandardImageValidationResult;
export function inspectSupportedImage(
  bytes: Uint8Array,
  declaredMimeType: string,
  filename: string,
  maxBytes: number,
  options: { allowHeif: true },
): ImageValidationResult;
export function inspectSupportedImage(
  bytes: Uint8Array,
  declaredMimeType: string,
  filename: string,
  maxBytes: number,
  options: { allowHeif?: boolean } = {},
): ImageValidationResult {
  if (bytes.byteLength < 12) return { valid: false, reason: 'EMPTY' };
  if (bytes.byteLength > maxBytes) return { valid: false, reason: 'TOO_LARGE' };
  const heifMimeType = options.allowHeif && (declaredMimeType === 'image/heic' || declaredMimeType === 'image/heif');
  if (!ACCEPTED_TYPES.has(declaredMimeType as StandardImageMimeType) && !heifMimeType) {
    return { valid: false, reason: 'UNSUPPORTED_MIME' };
  }

  let format: SupportedImageFormat;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) format = 'jpg';
  else if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) format = 'png';
  else if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) format = 'webp';
  else if (heifMimeType) {
    const heifFormat = inspectHeifFormat(bytes, declaredMimeType);
    if (!heifFormat) return { valid: false, reason: 'SIGNATURE_MISMATCH' };
    format = heifFormat;
  }
  else return { valid: false, reason: 'SIGNATURE_MISMATCH' };

  const mimeType: SupportedImageMimeType = format === 'jpg' ? 'image/jpeg' : `image/${format}`;
  if (declaredMimeType !== mimeType && !(format === 'heic' && declaredMimeType === 'image/heif')) {
    return { valid: false, reason: 'SIGNATURE_MISMATCH' };
  }
  const originalFilename = filename
    .replace(/[\\/]/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 255);
  if (!originalFilename) return { valid: false, reason: 'INVALID_FILENAME' };
  return { valid: true, image: { format, mimeType, originalFilename } };
}
