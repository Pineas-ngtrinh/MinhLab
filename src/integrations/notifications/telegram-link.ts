// Xử lý lệnh /start từ Telegram Bot để ghép nối challenge tự liên kết tài khoản.
import { AppError } from '../../lib/errors';
import { isRecord } from '../../lib/request-validation';
import type { TelegramStartIdentity } from '../../contracts/telegram-link';

export function parseTelegramLinkStart(update: unknown): TelegramStartIdentity | null {
  if (!isRecord(update) || !isRecord(update.message)) return null;
  const message = update.message;
  if (!isRecord(message.chat) || !isRecord(message.from) || message.chat.type !== 'private' || message.from.is_bot === true) return null;
  const sender = message.from;
  if (!Number.isSafeInteger(sender.id) || (sender.id as number) < 1 || message.chat.id !== sender.id || typeof message.text !== 'string') return null;
  const match = /^\/start link_([A-Za-z0-9_-]{43})$/.exec(message.text);
  if (!match) return null;
  const name = [sender.first_name, sender.last_name].filter(part => typeof part === 'string').join(' ');
  return { token: match[1], telegramId: String(sender.id), name: name.slice(0, 120) + (typeof sender.username === 'string' ? ` (@${sender.username.slice(0, 32)})` : '') };
}

export async function telegramBotUsername(): Promise<string> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !/^[A-Za-z0-9_-]{1,256}$/.test(process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? '')) throw new AppError('Bot Telegram chưa sẵn sàng. Vui lòng báo quản trị viên.');
  const call = async (method: 'getMe' | 'getWebhookInfo') => {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', signal: AbortSignal.timeout(8000) });
      const result: unknown = await response.json();
      if (!response.ok || !isRecord(result) || result.ok !== true || !isRecord(result.result)) throw new Error();
      return result.result;
    } catch { throw new AppError('Chưa kết nối được bot Telegram. Vui lòng thử lại sau.', 503); }
  };
  const [bot, webhook] = await Promise.all([
    call('getMe'),
    process.env.NODE_ENV === 'production' ? call('getWebhookInfo') : null,
  ]);
  if (webhook) {
    const expected = process.env.TELEGRAM_WEBHOOK_URL?.trim()
      || (URL.canParse(process.env.NEXT_PUBLIC_SITE_URL ?? '')
        ? new URL('/api/telegram/webhook', process.env.NEXT_PUBLIC_SITE_URL).href : '');
    const updates = webhook.allowed_updates;
    if (!expected || webhook.url !== expected || (Array.isArray(updates) && updates.length > 0
      && (!updates.includes('message') || !updates.includes('callback_query')))) {
      throw new AppError('Webhook chưa nhận đủ tin nhắn và thao tác bấm nút. Chạy npm run telegram:webhook:set trên VPS rồi thử lại.', 409);
    }
  }
  if (typeof bot.username !== 'string' || !/^[A-Za-z0-9_]{5,32}$/.test(bot.username)) throw new AppError('Bot Telegram chưa có tên hợp lệ.');
  return bot.username;
}
