// Truy vấn SQL phục vụ tự thiết lập định mức BOM/tồn kho cho sản phẩm chưa cấu hình.
import type { PoolClient } from 'pg';
import type { AutoVariantInput } from '../../domain/production/auto-spec';

// Kiểm tra mặt hàng đã từng được xác nhận tồn kho hay chưa.
export async function hasInventoryRecord(client: PoolClient, stockKey: string): Promise<boolean> {
    const result = await client.query('SELECT 1 FROM production_inventory WHERE stock_key=$1', [stockKey]);
    return (result.rowCount ?? 0) > 0;
}

// Đọc toàn bộ biến thể sản phẩm đang mở (bỏ qua sản phẩm đã lưu trữ ARCHIVED).
export async function listActiveCatalogVariants(client: PoolClient): Promise<AutoVariantInput[]> {
    const result = await client.query<{
        id: string;
        sku: string;
        slug: string;
        product_name: string;
        variant_name: string;
        color_name: string | null;
        length_mm: string | null;
        width_mm: string | null;
        height_mm: string | null;
        weight_grams: string | null;
    }>(`SELECT v.id, v.sku, p.slug, p.name AS product_name, v.variant_name, v.color_name,
               v.length_mm::text, v.width_mm::text, v.height_mm::text, v.weight_grams::text
        FROM product_variants v
        JOIN products p ON p.id = v.product_id
        WHERE p.publication_status <> 'ARCHIVED' AND v.status IN ('ACTIVE', 'OUT_OF_STOCK')
        ORDER BY p.sort_order, p.id, v.id`);

    return result.rows.map(row => ({
        id: row.id,
        sku: row.sku,
        slug: row.slug,
        productName: row.product_name,
        variantName: row.variant_name,
        colorName: row.color_name,
        lengthMm: row.length_mm ? Number(row.length_mm) : null,
        widthMm: row.width_mm ? Number(row.width_mm) : null,
        heightMm: row.height_mm ? Number(row.height_mm) : null,
        weightGrams: row.weight_grams ? Number(row.weight_grams) : null,
    }));
}
