// Liên kết tài khoản MinhLab với Telegram qua yêu cầu xác nhận.
import { AppError, RateLimitError } from '../../lib/errors';
import type { TelegramLinkStatus, TelegramStartIdentity } from '../../contracts/telegram-link';

export interface TelegramLinkRepository {
  status(userId: string): Promise<TelegramLinkStatus>;
  start(userId: string, requestId: string, hash: string): Promise<void>;
  propose(hash: string, identity: TelegramStartIdentity): Promise<boolean>;
  confirm(userId: string, requestId: string): Promise<void>;
  unlink(userId: string): Promise<void>;
}
export interface TelegramLinkDependencies {
  repository: TelegramLinkRepository;
  recordAttempt(key: string): Promise<number>;
  hash(value: string): string;
  token(): string;
  requestId(): string;
  botUsername(): Promise<string>;
}

// Ghép các bước tạo liên kết, xác nhận và gỡ liên kết.
export function createTelegramLinkService(deps: TelegramLinkDependencies) {
  return {
    // Đọc trạng thái liên kết của người dùng.
    status: (id: string) => deps.repository.status(id),
    // Giới hạn số lần tạo liên kết trước khi cấp mã mới.
    async start(userId: string) {
      if (await deps.recordAttempt(deps.hash(`telegram-link:${userId}`)) > 5) throw new RateLimitError('Đã tạo quá nhiều liên kết. Vui lòng thử lại sau 15 phút.');
      const username = await deps.botUsername();
      const token = deps.token();
      // Lưu bản băm của mã và dùng mã gốc trong đường dẫn gửi khách.
      await deps.repository.start(userId, deps.requestId(), deps.hash(token));
      return { url: `https://t.me/${username}?start=link_${token}` };
    },
    // Kiểm tra mã liên kết và định dạng mã người dùng Telegram.
    async propose(identity: TelegramStartIdentity) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(identity.token) || !/^[1-9][0-9]{0,19}$/.test(identity.telegramId)) return false;
      return deps.repository.propose(deps.hash(identity.token), { ...identity, name: identity.name.slice(0, 160) });
    },
    // Xác nhận đúng yêu cầu liên kết của người dùng.
    async confirm(userId: string, requestId: string) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) throw new AppError('Yêu cầu liên kết không hợp lệ.');
      await deps.repository.confirm(userId, requestId);
      return deps.repository.status(userId);
    },
    // Gỡ liên kết Telegram đang dùng.
    async unlink(userId: string) {
      await deps.repository.unlink(userId);
      return deps.repository.status(userId);
    },
  };
}
