// Tự sinh thông số máy, hồ sơ vật liệu và định mức linh kiện mặc định cho sản phẩm chưa cấu hình.
import type { ComponentSpec, Printer, ProfileSpec } from '../../contracts/production';

export interface AutoPrinterSpec extends Omit<Printer, 'id'> {
    plate: NonNullable<ProfileSpec['plate']>;
}

export interface AutoProfileSpec {
    key: string;
    printerCode: string;
    material: string;
    color: string;
    appearance: string;
}

export interface AutoVariantInput {
    id: string;
    sku: string;
    slug: string;
    productName: string;
    variantName: string;
    colorName: string | null;
    lengthMm: number | null;
    widthMm: number | null;
    heightMm: number | null;
    weightGrams: number | null;
}

// 2 máy in chuẩn của xưởng MinhLab.
export const STUDIO_PRINTERS: AutoPrinterSpec[] = [
    {
        code: 'SATURN-4U-16K',
        name: 'Elegoo Saturn 4 Ultra 16K',
        technology: 'SLA',
        status: 'AVAILABLE',
        plate: { width: 211.68, depth: 118.37, height: 220, margin: 4, spacing: 3 },
    },
    {
        code: 'A1-MINI',
        name: 'Bambu Lab A1 mini',
        technology: 'FDM',
        status: 'AVAILABLE',
        plate: { width: 180, depth: 180, height: 180, margin: 4, spacing: 3 },
    },
];

// 4 hồ sơ vật liệu cơ bản để gom mẻ chung giữa các đơn.
export const STUDIO_PROFILES: AutoProfileSpec[] = [
    { key: 'RESIN-WHITE', printerCode: 'SATURN-4U-16K', material: 'Resin-Trang', color: 'Trang', appearance: 'OPAQUE' },
    { key: 'RESIN-BLACK', printerCode: 'SATURN-4U-16K', material: 'Resin-Den', color: 'Den', appearance: 'OPAQUE' },
    { key: 'RESIN-CLEAR', printerCode: 'SATURN-4U-16K', material: 'Resin-Clear', color: 'Clear', appearance: 'CLEAR' },
    { key: 'PETG-ORANGE', printerCode: 'A1-MINI', material: 'PETG', color: 'Cam', appearance: 'OPAQUE' },
];

// Chuẩn hóa chuỗi để nhận diện loại sản phẩm từ tên/slug.
function normalizeText(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

// Chọn hồ sơ resin phù hợp dựa theo màu hoặc tên sản phẩm.
function pickResinProfile(variant: AutoVariantInput, isRobot: boolean, profiles: AutoProfileSpec[]): AutoProfileSpec {
    const text = normalizeText(`${variant.slug} ${variant.productName} ${variant.variantName} ${variant.colorName ?? ''}`);
    if (text.includes('clear') || text.includes('trong')) {
        return profiles.find(p => p.key === 'RESIN-CLEAR') ?? STUDIO_PROFILES.find(p => p.key === 'RESIN-CLEAR')!;
    }
    if (text.includes('black') || text.includes('den') || text.includes('three-claws') || text.includes('claw')) {
        return profiles.find(p => p.key === 'RESIN-BLACK') ?? STUDIO_PROFILES.find(p => p.key === 'RESIN-BLACK')!;
    }
    if (isRobot || text.includes('white') || text.includes('trang')) {
        return profiles.find(p => p.key === 'RESIN-WHITE') ?? STUDIO_PROFILES.find(p => p.key === 'RESIN-WHITE')!;
    }
    return profiles.find(p => p.key === 'RESIN-CLEAR') ?? STUDIO_PROFILES.find(p => p.key === 'RESIN-CLEAR')!;
}

// Nhận diện xem sản phẩm có phải dòng Robot / Art Toy nhiều cụm linh kiện hay không.
export function isMultiPartRobot(variant: AutoVariantInput): boolean {
    const text = normalizeText(`${variant.slug} ${variant.productName}`);
    if (text.includes('phu kien') || text.includes('maga') || text.includes('magazine') || text.includes('de chan') || text.includes('giap') || text.includes('armor') || text.includes('big-tank')) {
        return false;
    }
    return text.includes('robot') || text.includes('b-daman') || text.includes('bdaman') || text.includes('art toy') || text.includes('mascot') || text.includes('khi') || text.includes('combo');
}

// Tạo danh sách linh kiện tự động cho một biến thể sản phẩm, ưu tiên vật liệu/màu theo hồ sơ máy đang công bố của xưởng.
export function generateComponentsForVariant(variant: AutoVariantInput, profiles: AutoProfileSpec[] = STUDIO_PROFILES): { partKey: string; body: ComponentSpec }[] {
    const robot = isMultiPartRobot(variant);
    const resin = pickResinProfile(variant, robot, profiles);
    const fdm = profiles.find(p => p.key === 'PETG-ORANGE') ?? STUDIO_PROFILES.find(p => p.key === 'PETG-ORANGE')!;
    const finishedColor = variant.colorName || variant.variantName || 'Mặc định';

    if (robot) {
        const parts: [string, string, number, boolean, { width: number; depth: number; height: number }, AutoProfileSpec][] = [
            ['HEAD', 'Đầu', 1, false, { width: 30, depth: 30, height: 30 }, resin],
            ['ARMS', 'Nhóm tay trái/phải', 2, true, { width: 65, depth: 25, height: 45 }, resin],
            ['BODY', 'Thân', 1, false, { width: 35, depth: 30, height: 40 }, resin],
            ['BELLY', 'Nắp bụng', 1, false, { width: 25, depth: 15, height: 20 }, resin],
            ['LEGS', 'Nhóm chân', 2, false, { width: 50, depth: 30, height: 25 }, resin],
            ['CORE', 'Core và cò', 1, false, { width: 20, depth: 15, height: 20 }, fdm],
        ];
        return parts.map(([partKey, label, objectsPerUnit, mirrorRequired, envelope, profile]) => ({
            partKey,
            body: {
                name: `${variant.productName} · ${label}`,
                unit: 'nhóm',
                routing: 'PRINTED',
                objectsPerUnit,
                mirrorRequired,
                technology: profile.printerCode === 'A1-MINI' ? 'FDM' : 'SLA',
                material: profile.material,
                color: profile.color,
                appearance: profile.appearance,
                geometryCode: `${variant.sku.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 28)}-${partKey}`,
                finishedColor,
                envelope,
            },
        }));
    }

    // Phụ kiện / đế / chi tiết lẻ: lấy kích thước sản phẩm nếu có, ngược lại dùng khung chuẩn 60×40×50 mm.
    const width = Math.min(160, Math.max(15, Number(variant.lengthMm) || 60));
    const depth = Math.min(100, Math.max(15, Number(variant.widthMm) || 40));
    const height = Math.min(160, Math.max(15, Number(variant.heightMm) || 50));

    return [
        {
            partKey: 'PART',
            body: {
                name: `${variant.productName} · Cụm chi tiết`,
                unit: 'bộ',
                routing: 'PRINTED',
                objectsPerUnit: 1,
                mirrorRequired: false,
                technology: resin.printerCode === 'A1-MINI' ? 'FDM' : 'SLA',
                material: resin.material,
                color: resin.color,
                appearance: resin.appearance,
                geometryCode: `${variant.sku.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30)}-PART`,
                finishedColor,
                envelope: { width, depth, height },
            },
        },
    ];
}
