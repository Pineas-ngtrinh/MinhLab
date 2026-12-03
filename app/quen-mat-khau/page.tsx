// Trang /quen-mat-khau: yêu cầu mã đặt lại mật khẩu qua email.
import type { Metadata } from 'next';
import AccountActionForm from '../../src/components/auth/AccountActionForm';

export const metadata: Metadata = { title: 'Quên mật khẩu | MinhLab', robots: { index: false, follow: false } };

export default function Page() {
  return <AccountActionForm mode="request" />;
}
