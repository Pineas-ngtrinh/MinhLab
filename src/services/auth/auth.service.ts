// Xử lý đăng ký, đăng nhập, xác minh và phiên tài khoản.
import { AppError, RateLimitError } from '../../lib/errors';
import { isValidPhone } from '../../domain/phone';
import {
  isValidEmail,
  validateAccountPassword,
  validateDeliveryAddress,
  validatePersonName,
} from '../../domain/contact-validation';
import type { CustomerProfileData, UpdateCustomerProfileInput } from '../../contracts/auth';
import { accountIdentity, isAuthToken, normalizeAccountEmail, type AccountActionPurpose } from '../../domain/auth/account';
import { createAuthBootstrap } from './auth-bootstrap';
import type { AuthDependencies, AuthTransaction, RegisterAccountInput } from './auth.ports';

const INVALID_LOGIN = 'Email hoặc mật khẩu không chính xác.';
const INVALID_RESET = 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.';
const INVALID_RESET_CODE = 'Mã đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Bạn có thể yêu cầu mã mới.';
const INVALID_VERIFICATION = 'Mã xác minh không hợp lệ hoặc đã hết hạn. Bạn có thể yêu cầu gửi mã mới.';

// Kiểm tra mật khẩu theo quy tắc dùng chung.
function validatePassword(password: string): void {
  const error = validateAccountPassword(password);
  if (error) throw new AppError(error);
}

// Ghép các thao tác tài khoản với nơi lưu dữ liệu và gửi thư.
export function createAuthService(dependencies: AuthDependencies) {
  const bootstrap = createAuthBootstrap(dependencies);

  // Tạo mã xác thực rồi đưa thư vào hàng đợi.
  async function queueAccountAction(context: AuthTransaction, user: { id: string; email: string }, purpose: AccountActionPurpose, resetCode = false) {
    const normalized = normalizeAccountEmail(user.email);
    const token = purpose === 'EMAIL_VERIFICATION' || resetCode ? dependencies.tokens.createEmailCode() : dependencies.tokens.create();
    const hash = resetCode ? dependencies.tokens.hashResetCode(normalized, token)
      : dependencies.tokens.hash(purpose === 'EMAIL_VERIFICATION' ? `email-code:${normalized}:${token}` : token);
    await context.accounts.replaceAccountToken(user.id, purpose, hash);
    return context.notifications.accountAction(user, purpose, token, hash);
  }

  return {
    // Tạo tài khoản khách hàng cùng địa chỉ giao mặc định.
    async register(input: RegisterAccountInput) {
      const email = input.email.trim();
      const normalizedEmail = normalizeAccountEmail(email);
      if (!normalizedEmail || !input.fullName?.trim() || !input.password) {
        throw new AppError('Vui lòng điền đầy đủ Họ tên, Email và Mật khẩu.');
      }
      if (!isValidEmail(normalizedEmail)) throw new AppError('Email không hợp lệ.');
      validatePassword(input.password);
      const nameError = validatePersonName(input.fullName, 'Họ tên');
      if (nameError) throw new AppError(nameError);
      if (!isValidPhone(input.phone)) throw new AppError('Số điện thoại không hợp lệ.');
      const addressError = validateDeliveryAddress(input.deliveryAddress);
      if (addressError) throw new AppError(addressError);
      const verifyEmail = dependencies.requireVerifiedEmail();
      if (verifyEmail) dependencies.assertMailConfigured();
      await bootstrap();
      const passwordHash = await dependencies.passwords.hash(input.password);
      try {
        // Lưu tài khoản, quyền và địa chỉ trong cùng giao dịch.
        return await dependencies.transaction(async context => {
          const account = await context.accounts.createAccount({
            email, normalizedEmail, phone: input.phone.trim(),
            passwordHash, fullName: input.fullName.trim(),
            status: verifyEmail ? 'PENDING' : 'ACTIVE', role: 'CUSTOMER',
          });
          await context.accounts.grantRole(account.id, 'CUSTOMER');
          await context.saveDefaultAddress(account.id, {
            ...input.deliveryAddress,
            recipientName: input.fullName.trim(), recipientPhone: input.phone.trim(), isDefault: true,
          });
          const notificationId = verifyEmail ? await queueAccountAction(context, account, 'EMAIL_VERIFICATION') : null;
          return { ...accountIdentity(account), notificationId };
        });
      } catch (error: unknown) {
        // Đổi lỗi trùng dữ liệu thành thông báo cho người đăng ký.
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
          throw new AppError('Email hoặc số điện thoại này đã được sử dụng. Vui lòng đăng nhập hoặc chọn thông tin khác.');
        }
        throw error;
      }
    },

    // Kiểm tra người nhận trước khi cập nhật liên hệ và địa chỉ.
    async updateCustomerProfile(userId: string, input: UpdateCustomerProfileInput): Promise<CustomerProfileData> {
      const nameError = validatePersonName(input.fullName, 'Họ tên');
      if (nameError) throw new AppError(nameError);
      if (!isValidPhone(input.phone)) throw new AppError('Số điện thoại không hợp lệ.');
      const recipientNameError = validatePersonName(input.deliveryAddress.recipientName, 'Họ tên người nhận');
      if (recipientNameError) throw new AppError(recipientNameError);
      if (!isValidPhone(input.deliveryAddress.recipientPhone)) throw new AppError('Số điện thoại người nhận không hợp lệ.');
      const addressError = validateDeliveryAddress(input.deliveryAddress);
      if (addressError) throw new AppError(addressError);
      try {
        return await dependencies.transaction(async context => {
          const user = await context.accounts.updateCustomerContact(userId, input.fullName, input.phone);
          if (!user) throw new AppError('Không tìm thấy tài khoản đang hoạt động.', 404);
          const deliveryAddress = await context.saveDefaultAddress(user.id, { ...input.deliveryAddress, isDefault: true });
          return { user, deliveryAddress };
        });
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
          && 'constraint' in error && error.constraint === 'users_phone_key') {
          throw new AppError('Số điện thoại này đã được dùng cho tài khoản khác.', 409);
        }
        throw error;
      }
    },

    // Kiểm tra thông tin đăng nhập và trạng thái tài khoản.
    async login(email: string, password: string) {
      if (email.length > 255 || password.length > 128) throw new AppError(INVALID_LOGIN, 401);
      await bootstrap();
      const normalizedEmail = normalizeAccountEmail(email);
      const key = dependencies.tokens.hash(normalizedEmail);
      // Chặn thử mật khẩu quá nhiều lần cho cùng khóa theo dõi.
      if (await dependencies.accounts.recordAttempt(key) > 10) {
        throw new RateLimitError('Đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút.');
      }
      const account = await dependencies.accounts.findAccount(normalizedEmail);
      if (!account || !await dependencies.passwords.verify(password, account.passwordHash)) {
        throw new AppError(INVALID_LOGIN, 401);
      }
      if (dependencies.requireVerifiedEmail() && !account.emailVerifiedAt) throw new AppError('Vui lòng xác minh email trước khi đăng nhập.', 401);
      if (account.status !== 'ACTIVE') throw new AppError('Tài khoản hiện đang bị khóa hoặc chưa kích hoạt.', 401);
      await dependencies.accounts.clearAttempts(key);
      await dependencies.accounts.recordLogin(account.id);
      return accountIdentity(account);
    },

    // Gửi thư xác minh hoặc đặt lại mật khẩu theo mục đích yêu cầu.
    async requestAccountEmail(email: string, purpose: AccountActionPurpose, resetCode = false): Promise<string | null> {
      dependencies.assertMailConfigured();
      const normalizedEmail = normalizeAccountEmail(email);
      const key = dependencies.tokens.hash(`${purpose}:${normalizedEmail}`);
      if (await dependencies.accounts.recordAttempt(key) > 3) {
        throw new RateLimitError('Đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau 15 phút.');
      }
      return dependencies.transaction(async context => {
        const account = await context.accounts.lockAccountContact(normalizedEmail);
        if (!account || (purpose === 'EMAIL_VERIFICATION' && account.emailVerifiedAt)) return null;
        return queueAccountAction(context, account, purpose, resetCode && purpose === 'PASSWORD_RESET');
      });
    },

    // Kiểm tra mã hoặc liên kết xác minh email.
    async verifyAccountEmail(token: string, email?: string): Promise<void> {
      const isCode = /^[0-9]{8}$/.test(token);
      const normalized = normalizeAccountEmail(email ?? '');
      if (isCode && (!normalized || normalized.length > 255)) throw new AppError(INVALID_VERIFICATION);
      if (!isCode && !isAuthToken(token)) throw new AppError(INVALID_VERIFICATION);
      if (isCode && await dependencies.accounts.recordAttempt(dependencies.tokens.hash(`verify-code:${normalized}`)) > 10) {
        throw new RateLimitError('Đã nhập mã quá nhiều lần. Vui lòng thử lại sau 15 phút.');
      }
      const hash = dependencies.tokens.hash(isCode ? `email-code:${normalized}:${token}` : token);
      // Khóa mã trước khi xác minh để hai lần gửi cùng lúc không dùng lại mã.
      await dependencies.transaction(async ({ accounts }) => {
        const id = await accounts.lockTokenAccount(hash, 'EMAIL_VERIFICATION');
        if (!id || !await accounts.hasUsableTokenAtCurrentTime(hash, 'EMAIL_VERIFICATION')) throw new AppError(INVALID_VERIFICATION);
        await accounts.verifyEmail(id);
        await accounts.consumeAccountTokens(id, 'EMAIL_VERIFICATION');
        if (isCode) await accounts.clearAttempts(dependencies.tokens.hash(`verify-code:${normalized}`));
      });
    },

    // Kiểm tra mã khôi phục rồi thay mật khẩu tài khoản.
    async resetPassword(token: string, password: string, email?: string): Promise<void> {
      validatePassword(password);
      const byCode = email !== undefined;
      const normalized = normalizeAccountEmail(email ?? '');
      const invalid = byCode ? INVALID_RESET_CODE : INVALID_RESET;
      if (byCode) {
        if (!/^[0-9]{8}$/.test(token) || normalized.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new AppError(invalid);
        if (await dependencies.accounts.recordAttempt(dependencies.tokens.hash(`reset-code:${normalized}`)) > 5) {
          throw new RateLimitError('Đã nhập mã quá nhiều lần. Vui lòng thử lại sau 15 phút.');
        }
      } else if (!isAuthToken(token)) throw new AppError(invalid);
      const tokenHash = byCode ? dependencies.tokens.hashResetCode(normalized, token) : dependencies.tokens.hash(token);
      if (!await dependencies.accounts.hasUsableToken(tokenHash, 'PASSWORD_RESET')) {
        throw new AppError(invalid);
      }
      const passwordHash = await dependencies.passwords.hash(password);
      await dependencies.transaction(async ({ accounts }) => {
        const id = await accounts.lockTokenAccount(tokenHash, 'PASSWORD_RESET');
        if (!id) throw new AppError(invalid);
        if (!await accounts.hasUsableTokenAtCurrentTime(tokenHash, 'PASSWORD_RESET')) {
          throw new AppError(invalid);
        }
        // Lưu mật khẩu mới, vô hiệu mã khôi phục và thu hồi các phiên cũ.
        await accounts.updatePassword(id, passwordHash);
        await accounts.consumeAccountTokens(id, 'PASSWORD_RESET');
        await accounts.revokeAccountSessions(id);
      });
    },

    // Tạo phiên và chỉ lưu bản băm của mã phiên.
    async createSession(user: { id: string }): Promise<string> {
      const token = dependencies.tokens.create();
      await dependencies.accounts.createSession(user.id, dependencies.tokens.hash(token));
      return token;
    },

    // Tra cứu tài khoản từ mã phiên hợp lệ.
    async readSession(token: string | undefined) {
      if (!isAuthToken(token)) return null;
      return dependencies.accounts.findSession(dependencies.tokens.hash(token), dependencies.requireVerifiedEmail());
    },

    // Thu hồi phiên khi người dùng đăng xuất.
    async revokeSession(token: string | undefined): Promise<void> {
      if (isAuthToken(token)) await dependencies.accounts.revokeSession(dependencies.tokens.hash(token));
    },
  };
}
