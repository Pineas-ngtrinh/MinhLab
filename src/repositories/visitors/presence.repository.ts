// Truy vấn SQL cập nhật và đếm số phiên đang truy cập website gần đây.
import { query } from '../../lib/db';

export async function recordVisitor(visitorId: string): Promise<number> {
  // Keep expiry cleanup separate so simultaneous heartbeats never lock one another's rows.
  await query("DELETE FROM visitor_presence WHERE expires_at <= now() - interval '5 minutes'");
  const { rows } = await query<{ count: number }>(
    `WITH viewer AS (
       INSERT INTO visitor_presence (visitor_id, expires_at)
       VALUES ($1, now() + interval '90 seconds')
       ON CONFLICT (visitor_id) DO UPDATE SET expires_at = GREATEST(visitor_presence.expires_at, EXCLUDED.expires_at)
       RETURNING visitor_id
     )
     SELECT ((SELECT count(*) FROM visitor_presence WHERE expires_at > now() AND visitor_id <> $1) +
             (SELECT count(*) FROM viewer))::integer AS count`,
    [visitorId],
  );
  return rows[0].count;
}
