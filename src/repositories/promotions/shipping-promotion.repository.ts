import type { PoolClient } from 'pg';
import type { ShippingPromotion } from '../../contracts/shipping-promotion';
import { query, withTransaction } from '../../lib/db';
import { AppError } from '../../lib/errors';

const columns = 'enabled, starts_on::text AS "startsOn", ends_on::text AS "endsOn", revision';

export async function readShippingPromotion(client?: PoolClient, lock: false | 'SHARE' | 'UPDATE' = false): Promise<ShippingPromotion> {
  const lockClause = lock === 'UPDATE' ? ' FOR UPDATE' : lock === 'SHARE' ? ' FOR SHARE' : '';
  const result = client
    ? await client.query<ShippingPromotion>('SELECT ' + columns + ' FROM shipping_promotion WHERE id = true' + lockClause)
    : await query<ShippingPromotion>('SELECT ' + columns + ' FROM shipping_promotion WHERE id = true');
  if (!result.rows[0]) throw new AppError('Chưa có cấu hình khuyến mãi vận chuyển.', 503);
  return result.rows[0];
}

export async function saveShippingPromotion(value: ShippingPromotion, actorId: string): Promise<ShippingPromotion> {
  return withTransaction(async (client) => {
    // Khóa bản ghi FOR UPDATE trước khi đọc old_values và kiểm tra phiên bản để bảo đảm audit chính xác khi sửa đồng thời.
    const previous = await readShippingPromotion(client, 'UPDATE');
    if (previous.revision !== value.revision) {
      throw new AppError('Khuyến mãi đã được cập nhật ở nơi khác. Hãy tải cấu hình mới nhất trước khi lưu.', 409);
    }
    const updated = await client.query<ShippingPromotion>(
      'UPDATE shipping_promotion SET enabled=$1, starts_on=$2, ends_on=$3, revision=revision+1, updated_by=$4, updated_at=now() WHERE id=true AND revision=$5 RETURNING ' + columns,
      [value.enabled, value.startsOn, value.endsOn, actorId, value.revision],
    );
    if (!updated.rows[0]) {
      throw new AppError('Khuyến mãi đã được cập nhật ở nơi khác. Hãy tải cấu hình mới nhất trước khi lưu.', 409);
    }
    await client.query(
      "INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,old_values,new_values) VALUES($1,'SHIPPING_PROMOTION_CHANGED','SHIPPING_PROMOTION','00000000-0000-0000-0000-000000000041',$2::jsonb,$3::jsonb)",
      [actorId, JSON.stringify(previous), JSON.stringify(updated.rows[0])],
    );
    return updated.rows[0];
  });
}
