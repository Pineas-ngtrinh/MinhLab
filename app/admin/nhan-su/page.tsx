// Trang /admin/nhan-su: chỉ ADMIN dùng để tìm tài khoản và cấp/thu hồi 5 vai trò nhân sự.
import type { Metadata } from 'next';
import { TeamAccountsManager } from '../../../src/components/admin/team/TeamAccountsManager';

export const metadata: Metadata = { title: 'Tài khoản & phân quyền | MinhLab', robots: { index: false, follow: false } };

export default function TeamManagementPage() {
  return <TeamAccountsManager />;
}
