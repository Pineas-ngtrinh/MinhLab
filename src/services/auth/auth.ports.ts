// Khai báo các hàm phần xác thực cần dùng để lưu tài khoản, xử lý mật khẩu và gửi thư.
import type { AuthUser, RegisterAccountInput } from "../../contracts/auth";
import type {
  CreateCustomerAddressInput,
  CustomerAddressData,
} from "../../contracts/customer-addresses";
import type { RoleCode, RoleInfo } from "../../lib/auth-roles";
import type {
  Account,
  AccountContact,
  AccountActionPurpose,
  AuthSession,
} from "../../domain/auth/account";

// Mật khẩu đã được băm trước khi truyền dữ liệu này xuống nơi lưu tài khoản.
export interface NewAccount {
  email: string;
  normalizedEmail: string;
  phone: string | null;
  passwordHash: string;
  fullName: string;
  status: Account["status"];
  role: RoleCode;
}

export interface AdminBootstrapAccount {
  email: string;
  password: string;
  fullName: string;
}

export interface AuthRepository {
  // Tạo tài khoản, gán quyền và đọc thông tin người dùng.
  ensureRole(role: RoleInfo): Promise<void>;
  createBootstrapAccount(input: NewAccount): Promise<string | null>;
  hasRole(normalizedEmail: string, role: RoleCode): Promise<boolean>;
  grantRole(id: string, role: RoleCode): Promise<void>;
  createAccount(input: NewAccount): Promise<Account>;
  updateCustomerContact(
    id: string,
    fullName: string,
    phone: string,
  ): Promise<AuthUser | null>;
  findAccount(normalizedEmail: string): Promise<Account | null>;
  lockAccountContact(normalizedEmail: string): Promise<AccountContact | null>;

  // Theo dõi số lần thử để hạn chế yêu cầu quá nhiều.
  recordAttempt(keyHash: string): Promise<number>;
  clearAttempts(keyHash: string): Promise<void>;
  recordLogin(id: string): Promise<void>;

  // Quản lý mã xác minh email và mã đặt lại mật khẩu.
  replaceAccountToken(
    id: string,
    purpose: AccountActionPurpose,
    hash: string,
  ): Promise<void>;
  hasUsableToken(hash: string, purpose: AccountActionPurpose): Promise<boolean>;
  hasUsableTokenAtCurrentTime(
    hash: string,
    purpose: AccountActionPurpose,
  ): Promise<boolean>;
  lockTokenAccount(
    hash: string,
    purpose: AccountActionPurpose,
  ): Promise<string | null>;
  consumeAccountTokens(
    id: string,
    purpose: AccountActionPurpose,
  ): Promise<void>;
  verifyEmail(id: string): Promise<void>;
  updatePassword(id: string, hash: string): Promise<void>;

  // Tạo, kiểm tra và thu hồi phiên đăng nhập.
  revokeAccountSessions(id: string): Promise<void>;
  createSession(id: string, hash: string): Promise<void>;
  findSession(
    hash: string,
    requireVerifiedEmail: boolean,
  ): Promise<AuthSession | null>;
  revokeSession(hash: string): Promise<void>;
}

// Đưa thư xác minh hoặc đặt lại mật khẩu vào hàng đợi gửi.
export interface AccountNotifications {
  accountAction(
    user: Pick<AccountContact, "id" | "email">,
    purpose: AccountActionPurpose,
    token: string,
    hash: string,
  ): Promise<string>;
}

// Các thao tác cần lưu cùng nhau để tránh tài khoản có nhưng thiếu quyền hoặc địa chỉ.
export interface AuthTransaction {
  accounts: AuthRepository;
  notifications: AccountNotifications;
  saveDefaultAddress(
    userId: string,
    input: CreateCustomerAddressInput,
  ): Promise<CustomerAddressData>;
}

// Các hàm được truyền vào service, giúp đổi nơi lưu dữ liệu và viết test dễ hơn.
export interface AuthDependencies {
  accounts: AuthRepository;
  transaction<T>(
    operation: (context: AuthTransaction) => Promise<T>,
  ): Promise<T>;
  passwords: {
    hash(password: string): Promise<string>;
    verify(password: string, hash: string): Promise<boolean>;
  };
  tokens: {
    create(): string;
    createEmailCode(): string;
    hash(token: string): string;
    hashResetCode(email: string, code: string): string;
  };
  requireVerifiedEmail(): boolean;
  assertMailConfigured(): void;
  bootstrapAccount(): AdminBootstrapAccount | null;
}

export type { RegisterAccountInput };
