'use client';
// Trang /dang-ky: biểu mẫu tạo tài khoản khách hàng mới kèm chọn địa chỉ 2 cấp.

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EmailCodeVerification } from '../../src/components/auth/EmailCodeVerification';
import { DeliveryAddressFields } from '../../src/components/common/DeliveryAddressFields';
import { useAuth } from '../../src/context/AuthContext';
import { validateRegistrationFields } from '../../src/domain/contact-validation';
import {
  Lock,
  Mail,
  User,
  Phone,
  ArrowRight,
  AlertCircle,
  ShieldCheck,
  Eye,
  EyeOff,
} from 'lucide-react';

// Trang đăng ký tài khoản khách hàng (có chọn địa chỉ 2 cấp & kiểm tra chống spam)
export default function DangKyPage() {
  const router = useRouter();
  const { register } = useAuth();

  // Lưu biến thông tin nhập trên form đăng ký
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // Khóa chống bấm gửi 2 lần liên tiếp
  const submissionLock = useRef(false);
  const [verificationPending, setVerificationPending] = useState(false);

  // Xử lý khi người dùng bấm nút Tạo tài khoản
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submissionLock.current) return;
    setErrorMessage('');

    // Đọc địa chỉ 2 cấp (tỉnh/thành, phường/xã) và số nhà từ FormData
    const data = new FormData(e.currentTarget);
    const deliveryAddress = {
      addressLine: String(data.get('addressLine') ?? '').trim(),
      wardName: String(data.get('wardName') ?? '').trim(),
      provinceName: String(data.get('provinceName') ?? '').trim(),
    };
    // Kiểm tra đủ các trường bắt buộc
    if (!fullName.trim() || !email.trim() || !phone.trim() || !password || Object.values(deliveryAddress).some(value => !value)) {
      setErrorMessage('Vui lòng điền đầy đủ các trường bắt buộc.');
      return;
    }

    // Kiểm tra hợp lệ họ tên, email, SĐT Việt Nam, địa chỉ và mật khẩu (chặn spam)
    const validationError = validateRegistrationFields({
      fullName,
      email,
      phone,
      password,
      deliveryAddress,
    });
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    // Kiểm tra mật khẩu nhập lại có khớp không
    if (password !== confirmPassword) {
      setErrorMessage('Mật khẩu xác nhận không trùng khớp.');
      return;
    }

    submissionLock.current = true;
    setIsLoading(true);

    try {
      // Gọi API tạo tài khoản mới
      const registration = await register({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        deliveryAddress,
      });

      // Nếu bật xác minh email thì mở màn hình nhập mã 8 số, ngược lại vào thẳng tài khoản
      if (registration.requiresEmailVerification) setVerificationPending(true);
      else router.push('/tai-khoan');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Đăng ký tài khoản thất bại.');
    } finally {
      submissionLock.current = false;
      setIsLoading(false);
    }
  };

  if (verificationPending) return (
    <section className="mx-auto w-full max-w-lg px-5 py-16 text-[#F4F1EA]" aria-live="polite">
      <h1 className="text-2xl font-semibold">Xác minh email để hoàn tất đăng ký</h1>
      <div className="mt-6"><EmailCodeVerification initialEmail={email} /></div>
    </section>
  );

  return (
    <div className="min-h-[75vh] w-full flex items-center justify-center px-4 py-10 sm:py-14">
      <div className="w-full max-w-lg space-y-6">

        {/* Tiêu đề trang */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-[#141A21] border border-[#27313C] text-[10px] sm:text-[11px] font-mono tracking-wider text-[#A5ADB8] uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-[#EB4037]" />
            <span>TÀI KHOẢN KHÁCH HÀNG · MINHLAB</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F1EA]">
            Tạo tài khoản MinhLab
          </h1>

          <p className="text-xs sm:text-sm text-[#A5ADB8] max-w-md mx-auto leading-relaxed">
            Gửi yêu cầu in, xem đơn hàng và theo dõi tiến độ chế tác tại xưởng trong tài khoản của bạn.
          </p>
        </div>

        {/* Form Đăng Ký */}
        <form noValidate onSubmit={handleSubmit} className="p-6 sm:p-8 rounded-2xl bg-[#141A21] border border-[#27313C] space-y-4 text-left shadow-xl">
          {errorMessage && (
            <div role="alert" className="p-3.5 rounded-lg bg-[#EB4037]/15 border border-[#EB4037]/40 flex items-start gap-2.5 text-xs text-[#FF8179]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="register-name" className="text-xs font-mono text-[#A5ADB8] block">Họ và tên của bạn *</label>
            <div className="relative">
              <input
                id="register-name"
                autoComplete="name"
                type="text"
                maxLength={120}
                required
                placeholder="Nguyễn Văn An"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#27313C] bg-[#0F141A] text-[#F4F1EA] text-base sm:text-sm placeholder-[#737D89] focus:outline-none focus:border-[#EB4037]"
              />
              <User className="w-4 h-4 text-[#737D89] absolute left-3.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="register-email" className="text-xs font-mono text-[#A5ADB8] block">Địa chỉ Email *</label>
              <div className="relative">
                <input
                  id="register-email"
                  type="email"
                  maxLength={255}
                  autoComplete="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#27313C] bg-[#0F141A] text-[#F4F1EA] text-base sm:text-sm placeholder-[#737D89] focus:outline-none focus:border-[#EB4037]"
                />
                <Mail className="w-4 h-4 text-[#737D89] absolute left-3.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="register-phone" className="text-xs font-mono text-[#A5ADB8] block">Số điện thoại liên hệ *</label>
              <div className="relative">
                <input
                  id="register-phone"
                  autoComplete="tel"
                  type="tel"
                  required
                  maxLength={20}
                  placeholder="09xx xxx xxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#27313C] bg-[#0F141A] text-[#F4F1EA] font-mono text-base sm:text-sm placeholder-[#737D89] focus:outline-none focus:border-[#EB4037]"
                />
                <Phone className="w-4 h-4 text-[#737D89] absolute left-3.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>

          <DeliveryAddressFields />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="register-password" className="text-xs font-mono text-[#A5ADB8] block">Mật khẩu *</label>
              <div className="relative">
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                  placeholder="Tối thiểu 8 ký tự"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-12 py-2.5 rounded-lg border border-[#27313C] bg-[#0F141A] text-[#F4F1EA] text-base sm:text-sm placeholder-[#737D89] focus:outline-none focus:border-[#EB4037]"
                />
                <Lock className="w-4 h-4 text-[#737D89] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <button type="button" aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={showPassword} aria-controls="register-password" onClick={() => setShowPassword(value => !value)} className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-[#A5ADB8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]">{showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}</button>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="register-password-confirm" className="text-xs font-mono text-[#A5ADB8] block">Xác nhận mật khẩu *</label>
              <div className="relative">
                <input
                  id="register-password-confirm"
                  type={showConfirmation ? 'text' : 'password'}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                  placeholder="Nhập lại mật khẩu"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-10 pr-12 py-2.5 rounded-lg border border-[#27313C] bg-[#0F141A] text-[#F4F1EA] text-base sm:text-sm placeholder-[#737D89] focus:outline-none focus:border-[#EB4037]"
                />
                <Lock className="w-4 h-4 text-[#737D89] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <button type="button" aria-label={showConfirmation ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'} aria-pressed={showConfirmation} aria-controls="register-password-confirm" onClick={() => setShowConfirmation(value => !value)} className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-[#A5ADB8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A261]">{showConfirmation ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}</button>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#0F141A] border border-[#27313C] flex items-center gap-2.5 text-[11px] text-[#A5ADB8]">
            <ShieldCheck className="w-4 h-4 text-[#6F9576] shrink-0" />
            <span>Vui lòng nhập họ tên thật, số điện thoại Việt Nam, chọn tỉnh/thành – phường/xã và nhập số nhà, tên đường chính xác. Bạn có thể đổi địa chỉ mặc định trong Tài khoản.</span>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3 px-6 rounded-lg bg-[#EB4037] hover:bg-[#FF5147] text-white font-medium text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 shadow-subtle disabled:opacity-50"
          >
            <span>{isLoading ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-2 text-center text-xs text-[#A5ADB8]">
            <span>Đã có tài khoản? </span>
            <Link href="/dang-nhap" className="text-[#EB4037] hover:underline font-semibold">
              Đăng nhập ngay
            </Link>
          </div>
        </form>

      </div>
    </div>
  );
}
