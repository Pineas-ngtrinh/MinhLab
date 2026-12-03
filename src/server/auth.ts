// Ghép dependency phía server cho AuthService (DB transaction + credentials + email outbox).
import { query, withTransaction } from '../lib/db';
import { authPasswords, authTokens } from '../integrations/auth/credentials';
import { accountEmailNotifications } from '../integrations/notifications/account-email';
import { PostgresAuthRepository } from '../repositories/auth/auth.repository';
import { PostgresAddressBookWriter } from '../repositories/orders/address-book.repository';
import { createAuthService } from '../services/auth/auth.service';
import { adminBootstrapAccount, assertMailConfigured, requiresEmailVerification } from './auth-config';

/** Composition root keeps PostgreSQL, crypto and environment outside the use cases. */
export const AuthService = createAuthService({
  accounts: new PostgresAuthRepository({ query }),
  passwords: authPasswords,
  tokens: {
    ...authTokens,
    hashResetCode(email, code) {
      assertMailConfigured();
      return authTokens.hashResetCode(process.env.RESEND_API_KEY!, email, code);
    },
  },
  requireVerifiedEmail: requiresEmailVerification,
  assertMailConfigured,
  bootstrapAccount: adminBootstrapAccount,
  transaction: operation => withTransaction(client => operation({
    accounts: new PostgresAuthRepository(client),
    notifications: accountEmailNotifications(client, () => process.env.NEXT_PUBLIC_SITE_URL),
    saveDefaultAddress: (userId, input) => new PostgresAddressBookWriter(client).saveDefault(userId, input),
  })),
});

export const verifyAccountEmail = AuthService.verifyAccountEmail;
