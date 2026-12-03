// Hiển thị tóm tắt thông tin tài khoản và vai trò hiện hành của người đăng nhập.
import { LogOut } from 'lucide-react';
import { useState } from 'react';
import type { AuthUser } from '../../contracts/auth';
import { CustomerProfileEditor } from './CustomerProfileEditor';

interface AccountProfileProps {
  user: AuthUser;
  onLogout: () => Promise<void>;
  isLoggingOut: boolean;
  error: string;
}

export function AccountProfile({ user, onLogout, isLoggingOut, error }: AccountProfileProps) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <section aria-label="Thông tin tài khoản" className="space-y-3">
      <div className="p-6 sm:p-8 rounded-2xl bg-[#141A21] border border-[#27313C] flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-xl">
        <div className="flex min-w-0 items-center gap-4">
          <div aria-hidden="true" className="w-14 h-14 shrink-0 rounded-2xl bg-[#EB4037]/15 border border-[#EB4037]/30 flex items-center justify-center text-[#EB4037] font-bold text-xl font-mono">
            {user.fullName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 space-y-1">
            <h1 className="break-words text-xl sm:text-2xl font-bold text-[#F4F1EA]">{user.fullName}</h1>
            <p className="break-words text-xs text-[#A5ADB8] font-mono">
              Email: {user.email} {user.phone && `· SĐT: ${user.phone}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
        <button type="button" aria-expanded={editing} onClick={() => { setSaved(false); setEditing(!editing); }}
          className="inline-flex min-h-11 items-center rounded-lg border border-[#27313C] px-4 text-sm text-[#F4F1EA] hover:bg-[#1A222C]">
          {editing ? 'Ẩn chỉnh sửa' : 'Cập nhật thông tin cá nhân'}
        </button>
        <button
          type="button"
          onClick={() => void onLogout()}
          disabled={isLoggingOut}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-[#27313C] bg-[#0F141A] px-4 text-xs font-mono text-[#A5ADB8] transition-colors hover:bg-[#1A222C] hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
          <span>{isLoggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
        </button>
        </div>
      </div>
      {editing && <CustomerProfileEditor key={user.id} user={user} onSaved={() => { setEditing(false); setSaved(true); }} />}
      {saved && <p role="status" className="text-sm text-[#B4D1BA]">Đã lưu thông tin và địa chỉ mặc định.</p>}
      {error && <p role="alert" className="text-sm text-[#FF8179]">{error}</p>}
    </section>
  );
}
