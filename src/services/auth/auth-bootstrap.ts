// Chuẩn bị vai trò và tài khoản quản trị ban đầu.
import { ROLES } from '../../lib/auth-roles';
import { normalizeAccountEmail } from '../../domain/auth/account';
import type { AuthDependencies } from './auth.ports';

/** Chuẩn bị quyền ban đầu và cho phép chạy lại nếu gặp lỗi. */
export function createAuthBootstrap(dependencies: AuthDependencies): () => Promise<void> {
  let pending: Promise<void> | undefined;
  // Dùng chung lượt khởi tạo khi có nhiều yêu cầu đến cùng lúc.
  return async () => {
    pending ??= dependencies.transaction(async ({ accounts }) => {
      // Duyệt từng vai trò để bảo đảm dữ liệu quyền đã sẵn sàng.
      for (const role of Object.values(ROLES)) await accounts.ensureRole(role);
      const admin = dependencies.bootstrapAccount();
      if (!admin) return;
      const normalizedEmail = normalizeAccountEmail(admin.email);
      const id = await accounts.createBootstrapAccount({
        email: admin.email,
        normalizedEmail,
        phone: null,
        passwordHash: await dependencies.passwords.hash(admin.password),
        fullName: admin.fullName,
        role: 'ADMIN',
        status: 'ACTIVE',
      });
      // Chỉ cấp quyền khi vừa tạo được tài khoản mới.
      if (id) await accounts.grantRole(id, 'ADMIN');
      else if (!await accounts.hasRole(normalizedEmail, 'ADMIN')) {
        throw new Error('Bootstrap từ chối tự nâng quyền tài khoản đã tồn tại. Hãy cấp quyền qua quy trình quản trị riêng.');
      }
    }).catch((error: unknown) => {
      // Cho phép thử lại sau một lần khởi tạo thất bại.
      pending = undefined;
      throw error;
    });
    await pending;
  };
}
