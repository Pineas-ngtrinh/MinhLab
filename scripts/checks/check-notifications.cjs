/** Read-only diagnostics: counts only, never prints credentials, recipients or message bodies. */
process.env.MINHLAB_ENV_FROM_PROCESS = 'true';
const { createPool } = require('../lib/database.cjs');
async function main() {
  const configuration = {
    email: Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim()),
    telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim()),
  };
  console.log(JSON.stringify({ configuration }));
  const pool = createPool();
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      await client.query("SET LOCAL statement_timeout='5s'");
      const deliverableTelegramTypes = new Set(['STORE_ORDER_CREATED', 'STORE_PAYMENT_DECLARED', 'PRINT_REQUEST_SUBMITTED']);
      for (const table of ['email_outbox', 'telegram_outbox']) {
        const summary = await client.query(`SELECT notification_type,status,count(*)::int AS count,
          count(*) FILTER (WHERE attempts>=5 AND status<>'SENT' AND last_error IS DISTINCT FROM 'ACCOUNT_TOKEN_UNUSABLE')::int AS exhausted,
          count(*) FILTER (WHERE status<>'SENT' AND attempts<5 AND created_at<now()-interval '15 minutes')::int AS delayed
          FROM ${table} GROUP BY notification_type,status ORDER BY notification_type,status`);
        console.log(JSON.stringify({ queue: table, summary: summary.rows }));
        const actionable = table === 'telegram_outbox'
          ? summary.rows.filter(row => deliverableTelegramTypes.has(row.notification_type))
          : summary.rows;
        if (actionable.some(row => row.exhausted || row.delayed)) process.exitCode = 1;
      }
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  } finally { await pool.end(); }
  if (!configuration.email || !configuration.telegram) process.exitCode = 1;
  console.log('Chỉ kiểm kê; chưa gọi Resend/Telegram. SENT là nhà cung cấp đã nhận, chưa xác nhận người dùng đã đọc.');
}
main().catch(error => { console.error(`Không kiểm tra được hàng đợi: ${error.code || 'CONFIGURATION_OR_DATABASE_ERROR'}`); process.exitCode = 1; });
