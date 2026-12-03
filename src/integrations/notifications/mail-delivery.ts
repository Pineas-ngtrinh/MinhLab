// Adapter gửi email từ bảng email_outbox qua Resend kèm cơ chế thử lại an toàn.
import type { Pool } from 'pg';

interface OutboxMail {
  id: string;
  recipient: string;
  subject: string;
  body_text: string;
  usable: boolean;
}

export type MailDeliveryResult = 'empty' | 'sent' | 'failed' | 'discarded';

/** Lock one committed outbox row so an immediate send and the retry worker cannot race. */
export async function deliverQueuedMail(pool: Pool, id?: string): Promise<MailDeliveryResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error('Chưa cấu hình RESEND_API_KEY và EMAIL_FROM.');

  const client = await pool.connect();
  let discardClient = false;
  try {
    await client.query('BEGIN');
    const result = await client.query<OutboxMail>(`SELECT id,recipient,subject,body_text,
      notification_type NOT IN ('EMAIL_VERIFICATION','PASSWORD_RESET') OR EXISTS (
        SELECT 1 FROM account_tokens t
        WHERE t.purpose=email_outbox.notification_type
          AND t.token_hash=substring(email_outbox.dedup_key FROM length(email_outbox.notification_type)+2)
          AND t.expires_at>clock_timestamp() AND t.used_at IS NULL
      ) AS usable FROM email_outbox
      WHERE status <> 'SENT' AND attempts < 5 AND retry_after <= now()
        AND ($1::uuid IS NULL OR id = $1::uuid)
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`, [id ?? null]);
    const mail = result.rows[0];
    if (!mail) {
      await client.query('COMMIT');
      return 'empty';
    }
    if (!mail.usable) {
      await client.query(`UPDATE email_outbox SET status='FAILED',attempts=5,last_error='ACCOUNT_TOKEN_UNUSABLE',
        body_text=CASE WHEN notification_type='PASSWORD_RESET' THEN 'Yêu cầu đặt lại mật khẩu đã hết hiệu lực.' ELSE body_text END
        WHERE id=$1`, [mail.id]);
      await client.query('COMMIT');
      return 'discarded';
    }

    let outcome: MailDeliveryResult = 'sent';
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(15_000),
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `minhlab-${mail.id}`,
        },
        body: JSON.stringify({ from, to: [mail.recipient], subject: mail.subject, text: mail.body_text }),
      });
      if (!response.ok) throw new Error(`Mail provider HTTP ${response.status}`);
      const payload: unknown = await response.json();
      const providerId = typeof payload === 'object' && payload !== null && 'id' in payload && typeof payload.id === 'string'
        ? payload.id.trim() : null;
      if (!providerId) throw new Error('Mail provider did not acknowledge a message ID.');
      await client.query(`UPDATE email_outbox SET status='SENT', attempts=attempts+1,
        sent_at=now(), last_error=NULL, provider_message_id=$2,
        body_text=CASE WHEN notification_type='PASSWORD_RESET' THEN 'Email đặt lại mật khẩu đã gửi.' ELSE body_text END
        WHERE id=$1`, [mail.id, providerId]);
    } catch (error: unknown) {
      outcome = 'failed';
      const message = error instanceof Error ? error.message : 'Mail provider failed';
      await client.query(`UPDATE email_outbox SET status='FAILED', attempts=attempts+1,
        retry_after=now()+interval '5 minutes', last_error=$2 WHERE id=$1`, [mail.id, message]);
    }
    await client.query('COMMIT');
    return outcome;
  } catch (error: unknown) {
    try { await client.query('ROLLBACK'); } catch { discardClient = true; }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
