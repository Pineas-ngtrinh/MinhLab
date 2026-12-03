// Trang /xac-thuc-email: nhập mã xác minh 8 chữ số để kích hoạt tài khoản mới.
import type { Metadata } from 'next';
import AccountActionForm from '../../src/components/auth/AccountActionForm';

export const metadata: Metadata = { title: 'Xác minh email | MinhLab', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';
  return <AccountActionForm mode="verify" token={token} />;
}
