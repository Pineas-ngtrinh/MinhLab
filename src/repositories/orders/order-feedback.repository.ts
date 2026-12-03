// Truy vấn SQL lưu và đọc góp ý đánh giá cho đơn hàng đã hoàn tất.
import { query } from '../../lib/db';
import type { OrderFeedbackData } from '../../contracts/orders';

export interface OrderFeedbackRow {
  order_id: string;
  rating: number;
  comment: string | null;
  updated_at: Date;
}

export function presentOrderFeedback(row: Pick<OrderFeedbackRow, 'rating' | 'comment' | 'updated_at'>): OrderFeedbackData {
  return { rating: row.rating, comment: row.comment ?? undefined, updatedAt: row.updated_at.toISOString() };
}

export async function saveOrderFeedback(
  orderNumber: string, customerId: string | null, tokenHash: string | null, rating: number, comment: string,
) {
  const { rows } = await query<{ rating: number | null; comment: string | null; updated_at: Date | null }>(
    `WITH accessible AS (
       SELECT o.id, o.order_status FROM orders o
       WHERE o.order_number=$1 AND o.admin_archived_at IS NULL
         AND (o.customer_id=$2::uuid OR EXISTS (
           SELECT 1 FROM order_tracking_tokens t
           WHERE t.order_id=o.id AND t.token_hash=$3 AND t.expires_at>clock_timestamp()
         ))
       FOR UPDATE OF o
     ), saved AS (
       INSERT INTO order_feedback (order_id,rating,comment)
       SELECT id,$4::smallint,NULLIF($5::text,'') FROM accessible WHERE order_status='COMPLETED'
       ON CONFLICT (order_id) DO UPDATE SET rating=EXCLUDED.rating, comment=EXCLUDED.comment,
         updated_at=CASE WHEN (order_feedback.rating,order_feedback.comment)
           IS DISTINCT FROM (EXCLUDED.rating,EXCLUDED.comment) THEN now() ELSE order_feedback.updated_at END
       RETURNING order_id,rating,comment,updated_at
     )
     SELECT s.rating,s.comment,s.updated_at FROM accessible a LEFT JOIN saved s ON s.order_id=a.id`,
    [orderNumber, customerId, tokenHash, rating, comment],
  );
  const row = rows[0];
  if (!row) return null;
  return { feedback: row.rating !== null && row.updated_at
    ? presentOrderFeedback({ rating: row.rating, comment: row.comment, updated_at: row.updated_at })
    : null };
}
