'use client';
// Context giữ trạng thái đăng nhập hiện hành trên toàn bộ website và cung cấp hàm đăng nhập/đăng xuất.

/**
 * =====================================================================
 * MINHLAB 3D - AUTHENTICATION CONTEXT (QUẢN LÝ PHIÊN ĐĂNG NHẬP & PHÂN QUYỀN)
 * =====================================================================
 * Quản lý phiên đăng nhập cho 5 vai trò:
 *  - CUSTOMER, WORKSHOP_OPERATOR, ADMIN
 * Phiên dùng cookie HttpOnly và được kiểm chứng với database phía server.
 * =====================================================================
 */

import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { ROLES, type RoleCode, type RoleInfo } from '../lib/auth-roles';
import type { AuthUser, CustomerProfileData, RegisterAccountInput, RegistrationResult, UpdateCustomerProfileInput } from '../contracts/auth';
import type { ApiResponse } from '../contracts/api';

interface AuthContextType {
  user: AuthUser | null;
  role: RoleCode | null;
  roleInfo: RoleInfo | null;
  isAuthenticated: boolean;
  isAuthReady: boolean;
  sessionUnavailable: boolean;
  retrySession: () => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (data: RegisterAccountInput) => Promise<RegistrationResult>;
  updateCustomerProfile: (data: UpdateCustomerProfileInput) => Promise<CustomerProfileData>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Lưu biến phiên đăng nhập hiện tại trên trình duyệt
  const identityRevision = useRef(0);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);

  // Khôi phục phiên đăng nhập từ cookie HttpOnly do server xác thực (không lưu token ở localStorage)
  useEffect(() => {
    const revision = identityRevision.current;
    let disposed = false;
    let activeRequest: AbortController | undefined;
    const isCurrent = () => !disposed && identityRevision.current === revision;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    async function restoreSession(retried = false) {
      if (!isCurrent()) return;
      const request = new AbortController();
      activeRequest = request;
      const deadline = setTimeout(() => request.abort(), 7000);
      try {
        const response = await fetch('/api/session', {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: request.signal,
        });
        if (!response.ok) throw new Error('Không thể kiểm tra phiên.');
        const result: { success?: boolean; data?: AuthUser | null } | null = await response.json();
        if (result?.success !== true || result.data === undefined) throw new Error('Kết quả kiểm tra phiên không hợp lệ.');
        if (!isCurrent()) return;
        setUser(result.data);
        setSessionUnavailable(false);
        setIsAuthReady(true);
      } catch {
        if (!isCurrent()) return;
        // A failed request says nothing about whether the cookie is still valid.
        if (!retried) retryTimer = setTimeout(() => void restoreSession(true), 800);
        else setSessionUnavailable(true);
      } finally {
        clearTimeout(deadline);
      }
    }

    void restoreSession();
    return () => {
      disposed = true;
      activeRequest?.abort();
      clearTimeout(retryTimer);
    };
  }, [sessionAttempt]);

  function retrySession() {
    setSessionUnavailable(false);
    setSessionAttempt((attempt) => attempt + 1);
  }

  // Đăng nhập bằng email và mật khẩu
  const login = async (email: string, password: string): Promise<AuthUser> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    const result: { success?: boolean; error?: string; data?: AuthUser } = await res.json();
    if (!res.ok || !result.success || !result.data) {
      throw new Error(result.error || 'Đăng nhập thất bại.');
    }

    identityRevision.current += 1;
    const authUser = result.data;
    setUser(authUser);
    setSessionUnavailable(false);
    setIsAuthReady(true);
    return authUser;
  };

  // Đăng ký tài khoản mới
  const register = async (input: RegisterAccountInput): Promise<RegistrationResult> => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    const result: { success?: boolean; error?: string; data?: AuthUser; requiresEmailVerification?: boolean } = await res.json();
    if (!res.ok || !result.success || !result.data) {
      throw new Error(result.error || 'Đăng ký thất bại.');
    }

    identityRevision.current += 1;
    const authUser = result.data;
    const requiresEmailVerification = result.requiresEmailVerification === true;
    if (!requiresEmailVerification) setUser(authUser);
    setSessionUnavailable(false);
    setIsAuthReady(true);
    return { user: authUser, requiresEmailVerification };
  };

  // Đăng xuất và xóa phiên trên server
  const logout = async () => {
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    if (!response.ok) throw new Error('Chưa thể đăng xuất. Vui lòng thử lại khi có kết nối.');
    identityRevision.current += 1;
    setUser(null);
    setSessionUnavailable(false);
    setIsAuthReady(true);
  };

  // Cập nhật thông tin cá nhân và địa chỉ giao hàng mặc định
  const updateCustomerProfile = async (input: UpdateCustomerProfileInput): Promise<CustomerProfileData> => {
    const revision = identityRevision.current;
    const response = await fetch('/api/customer/profile', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    });
    const result: ApiResponse<CustomerProfileData> = await response.json();
    if (!response.ok || !result.success) throw new Error(result.success ? 'Không thể lưu thông tin cá nhân.' : result.error);
    if (revision === identityRevision.current && user?.id === result.data.user.id) {
      identityRevision.current += 1;
      setUser(result.data.user);
    }
    return result.data;
  };

  const role = user?.role || null;
  const roleInfo = role ? ROLES[role] : null;

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        roleInfo,
        isAuthenticated: !!user,
        isAuthReady,
        sessionUnavailable,
        retrySession,
        login,
        register,
        updateCustomerProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
