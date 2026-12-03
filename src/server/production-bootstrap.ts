// Tự thiết lập máy in, hồ sơ vật liệu, linh kiện và BOM cho mọi sản phẩm chưa cấu hình.
import { createHash } from 'node:crypto';
import { withTransaction } from '../lib/db';
import { PostgresProductionWriter, lockProduction } from '../repositories/production/production.repository';
import { hasInventoryRecord, listActiveCatalogVariants } from '../repositories/production/bootstrap.repository';
import { materialStockKey, revisionProblems } from '../domain/production/planning';
import {
    STUDIO_PRINTERS,
    STUDIO_PROFILES,
    generateComponentsForVariant,
} from '../domain/production/auto-spec';
import { AppError } from '../lib/errors';
import type { RevisionInput } from '../contracts/production';

function codeFor(prefix: string, seed: string): string {
    return `${prefix}-${createHash('sha256').update(seed).digest('hex').slice(0, 12).toUpperCase()}`;
}

export interface AutoConfigureResult {
    printersAdded: number;
    profilesAdded: number;
    variantsConfigured: number;
    totalVariants: number;
    explanation: string;
}

// Quét toàn bộ sản phẩm chưa lưu trữ trên web và tạo đủ định mức sản xuất, không chạm đơn hàng/thanh toán thật.
export async function autoConfigureAllProducts(actorId: string): Promise<AutoConfigureResult> {
    return withTransaction(async (client) => {
        await lockProduction(client);
        const writer = new PostgresProductionWriter(client);
        let snapshot = await writer.snapshot();

        let printersAdded = 0;
        let profilesAdded = 0;
        let variantsConfigured = 0;

        // 1. Đảm bảo 2 máy in chuẩn của xưởng đã có và sẵn sàng.
        const printerIdByCode = new Map(snapshot.printers.map(p => [p.code, p.id]));
        for (const spec of STUDIO_PRINTERS) {
            if (!printerIdByCode.has(spec.code)) {
                const { plate: _plate, ...printer } = spec;
                const id = await writer.savePrinter(printer, actorId);
                printerIdByCode.set(spec.code, id);
                printersAdded += 1;
            }
        }

        // Lưu và công bố nhanh một bản kỹ thuật trong cùng giao dịch.
        const publishRevision = async (input: RevisionInput): Promise<string> => {
            snapshot = await writer.snapshot();
            const problems = revisionProblems(input, snapshot);
            if (problems.length) {
                throw new AppError(`Cấu hình tự động chưa hợp lệ: ${problems.join(', ')}`, 409);
            }
            const id = await writer.saveRevision(input, actorId);
            await writer.setRevision(id, 'DRAFT', actorId, true);
            await writer.setRevision(id, 'PUBLISHED', actorId, true);
            await writer.audit('AUTO_CONFIG_PUBLISHED', id, actorId, { kind: input.kind, code: input.code });
            return id;
        };

        // Ghi nhận tồn kho mặc định chỉ khi mặt hàng chưa từng kiểm kê (không ghi đè tồn kho thật).
        const ensureInventory = async (stockKey: string, defaultQty: number) => {
            if (!(await hasInventoryRecord(client, stockKey))) {
                await writer.inventory(stockKey, defaultQty, 0, actorId);
            }
        };

        // 2. Đảm bảo 4 hồ sơ vật liệu chuẩn đã công bố và giữ đúng vật liệu/màu thực tế nếu xưởng đã công bố trước đó.
        snapshot = await writer.snapshot();
        const resolvedProfiles = [] as typeof STUDIO_PROFILES;
        for (const profile of STUDIO_PROFILES) {
            const printerSpec = STUDIO_PRINTERS.find(p => p.code === profile.printerCode)!;
            const printerId = printerIdByCode.get(profile.printerCode)!;
            const code = `PROFILE-${profile.key}`;
            const existing = snapshot.revisions.find(
                r => r.kind === 'PROFILE' && r.status === 'PUBLISHED' && (r.code === code || (
                    r.printerId === printerId &&
                    r.body.technology === printerSpec.technology &&
                    r.body.material === profile.material &&
                    r.body.color === profile.color &&
                    r.body.appearance === profile.appearance
                )),
            );
            const body = {
                name: `${printerSpec.name} · ${profile.color}`,
                technology: printerSpec.technology,
                material: profile.material,
                color: profile.color,
                appearance: profile.appearance,
                processCode: `AUTO-${profile.key}-01`,
                plate: printerSpec.plate,
            };
            if (!existing) {
                await publishRevision({ kind: 'PROFILE', code, printerId, body });
                profilesAdded += 1;
                resolvedProfiles.push(profile);
                await ensureInventory(materialStockKey(body), 5000);
            } else if (existing.kind === 'PROFILE') {
                resolvedProfiles.push({
                    ...profile,
                    material: existing.body.material,
                    color: existing.body.color,
                    appearance: existing.body.appearance,
                });
                await ensureInventory(materialStockKey(existing.body), 5000);
            }
        }

        // 3. Đảm bảo có linh kiện vật tư đóng gói dùng chung.
        snapshot = await writer.snapshot();
        let packagingId = snapshot.revisions.find(r => r.kind === 'COMPONENT' && r.code === 'PACKAGING-01' && r.status === 'PUBLISHED')?.id;
        if (!packagingId) {
            packagingId = await publishRevision({
                kind: 'COMPONENT',
                code: 'PACKAGING-01',
                body: {
                    name: 'Bộ vật tư đóng gói',
                    unit: 'bộ',
                    routing: 'PURCHASED',
                    objectsPerUnit: 1,
                    mirrorRequired: false,
                    technology: '',
                    material: 'Hộp và túi bảo vệ',
                    color: 'Mặc định',
                    appearance: 'OPAQUE',
                },
            });
        }
        await ensureInventory(`component:${packagingId}`, 1000);

        // 4. Đọc toàn bộ biến thể đang mở và tạo định mức cho sản phẩm chưa có BOM.
        const variants = await listActiveCatalogVariants(client);
        snapshot = await writer.snapshot();

        for (const variant of variants) {
            const existingBom = snapshot.revisions.find(
                r => r.kind === 'BOM' && r.variantId === variant.id && r.status === 'PUBLISHED',
            );
            if (existingBom && existingBom.kind === 'BOM') {
                await ensureInventory(`finished:${variant.id}:${existingBom.id}`, 0);
                for (const line of existingBom.body.lines) {
                    await ensureInventory(`component:${line.componentRevisionId}`, 0);
                }
                continue;
            }

            const partSpecs = generateComponentsForVariant(variant, resolvedProfiles);
            const lines: { componentRevisionId: string; quantity: number }[] = [];

            for (const part of partSpecs) {
                const compCode = codeFor('LK', `${variant.id}:${part.partKey}`);
                const existingComp = snapshot.revisions.find(
                    r => r.kind === 'COMPONENT' && r.code === compCode && r.status === 'PUBLISHED',
                );
                const compId = existingComp
                    ? existingComp.id
                    : await publishRevision({ kind: 'COMPONENT', code: compCode, body: part.body });
                await ensureInventory(`component:${compId}`, 0);
                lines.push({ componentRevisionId: compId, quantity: 1 });
            }

            lines.push({ componentRevisionId: packagingId, quantity: 1 });
            const bomId = await publishRevision({
                kind: 'BOM',
                code: codeFor('BOM', variant.id),
                variantId: variant.id,
                body: { lines },
            });
            await ensureInventory(`finished:${variant.id}:${bomId}`, 0);
            variantsConfigured += 1;
        }

        // Bắn sự kiện để Agent nhận biết cấu hình mới.
        await writer.event('ManufacturingRevisionPublished', actorId);

        const explanation = variantsConfigured > 0
            ? `Đã tự thiết lập định mức cho ${variantsConfigured}/${variants.length} sản phẩm. Bạn có thể bấm lập phương án ngay.`
            : `Tất cả ${variants.length} sản phẩm đã có đủ định mức sẵn sàng cho Agent.`;

        return {
            printersAdded,
            profilesAdded,
            variantsConfigured,
            totalVariants: variants.length,
            explanation,
        };
    });
}
