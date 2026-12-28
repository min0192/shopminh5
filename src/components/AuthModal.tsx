import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Lock, User as UserIcon, Mail, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { TurnstileWidget } from './TurnstileWidget';

export const AuthModal: React.FC = () => {
  const { authModal, openAuthModal, refreshAuth, pushToast, turnstileSiteKey, themeConfig } = useApp();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [refCode, setRefCode] = useState('');
  const [remember, setRemember] = useState(true);
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [usernameCheck, setUsernameCheck] = useState<{
    checking: boolean;
    available?: boolean;
    message?: string;
  }>({ checking: false });

  const isLogin = authModal === 'login';

  // Live check username availability when registering
  useEffect(() => {
    if (!authModal || isLogin || showForgot) {
      setUsernameCheck({ checking: false });
      return;
    }
    const clean = username.trim();
    if (!clean) {
      setUsernameCheck({ checking: false });
      return;
    }
    const timer = setTimeout(async () => {
      setUsernameCheck({ checking: true });
      try {
        const res = await apiFetch<{ valid: boolean; available: boolean; error: string | null }>(
          `/api/auth/check-username?username=${encodeURIComponent(clean)}`
        );
        if (!res.valid || !res.available) {
          setUsernameCheck({
            checking: false,
            available: false,
            message: res.error || 'Tên tài khoản đã tồn tại.',
          });
        } else {
          setUsernameCheck({
            checking: false,
            available: true,
            message: 'Tên tài khoản có thể sử dụng.',
          });
        }
      } catch {
        setUsernameCheck({ checking: false });
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [username, authModal, isLogin, showForgot]);

  if (!authModal) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (isLogin) {
        const res = await apiFetch<{ user: { role: 'member' | 'ctv' | 'admin' }; redirectTo: string }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ username, password, remember, turnstileToken }),
          }
        );
        await refreshAuth();
        pushToast('success', 'Đăng nhập thành công!');
        openAuthModal(null);
        if (res.user.role === 'admin') {
          navigate('/admin', { replace: true });
        } else if (res.user.role === 'ctv') {
          navigate('/ctv', { replace: true });
        }
      } else {
        if (usernameCheck.available === false) {
          setError(usernameCheck.message || 'Tên tài khoản đã tồn tại.');
          setSubmitting(false);
          return;
        }
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ username, password, email, refCode, turnstileToken }),
        });
        await refreshAuth();
        pushToast('success', 'Tạo tài khoản thành công!');
        openAuthModal(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Có lỗi xảy ra.');
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setForgotMessage('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail, turnstileToken }),
      });
      setForgotMessage(res.message);
      pushToast('success', 'Đã gửi mật khẩu mới về email của bạn!');
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi email khôi phục.');
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4"
      onClick={() => openAuthModal(null)}
    >
      <div
        className="swal2-popup w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden font-body"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-6 py-4 text-white flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, var(--primary-color), var(--secondary-color))' }}
        >
          <div>
            <h2 className="text-lg font-bold font-nav uppercase">
              {showForgot ? 'Khôi phục mật khẩu' : isLogin ? 'Đăng nhập tài khoản' : 'Tạo tài khoản mới'}
            </h2>
            <p className="text-xs text-white/80">
              {showForgot ? 'Hệ thống tạo mật khẩu mới ngẫu nhiên và gửi về email' : 'Hệ thống tài khoản SHOPMINH5'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openAuthModal(null)}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {showForgot ? (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-300 text-xs font-semibold">
                  {error}
                </div>
              )}
              {forgotMessage && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{forgotMessage}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                  Email đã đăng ký tài khoản
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="nhap-email-cua-ban@gmail.com"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:border-[var(--primary-color)]"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Hệ thống sẽ tự động đổi mật khẩu ngẫu nhiên mới và gửi trực tiếp về địa chỉ email này.
                </p>
              </div>

              <TurnstileWidget
                siteKey={turnstileSiteKey}
                action="forgot"
                theme={themeConfig.theme === 'dark' ? 'dark' : 'light'}
                resetKey={turnstileResetKey}
                onTokenChange={setTurnstileToken}
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl text-white font-bold text-sm shadow-lg product-btn-view cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Đang gửi email...' : 'GỬI MẬT KHẨU MỚI VỀ EMAIL'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setError('');
                  setForgotMessage('');
                  setShowForgot(false);
                }}
                className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 font-semibold text-sm cursor-pointer"
              >
                Quay lại đăng nhập
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-300 text-xs font-semibold">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                  Tên tài khoản
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Nhập tên tài khoản..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:border-[var(--primary-color)]"
                  />
                </div>
                {!isLogin && usernameCheck.message && (
                  <p
                    className={`mt-1 text-[11px] font-semibold flex items-center gap-1 ${
                      usernameCheck.available ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {usernameCheck.available ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5" />
                    )}
                    {usernameCheck.message}
                  </p>
                )}
              </div>

              {!isLogin && (
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                    Email (bắt buộc để khôi phục mật khẩu)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="email@gmail.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:border-[var(--primary-color)]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:border-[var(--primary-color)]"
                  />
                </div>
              </div>

              {!isLogin && (
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                    Mã giới thiệu (nếu có)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={refCode}
                      onChange={(e) => setRefCode(e.target.value)}
                      placeholder="Nhập mã giới thiệu..."
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:border-[var(--primary-color)]"
                    />
                  </div>
                </div>
              )}

              {isLogin && (
                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      className="accent-[var(--primary-color)]"
                    />
                    Ghi nhớ đăng nhập
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setForgotMessage('');
                      setShowForgot(true);
                    }}
                    className="text-[var(--primary-color)] hover:underline font-semibold cursor-pointer"
                  >
                    Quên mật khẩu?
                  </button>
                </div>
              )}

              <TurnstileWidget
                siteKey={turnstileSiteKey}
                action={isLogin ? 'login' : 'register'}
                theme={themeConfig.theme === 'dark' ? 'dark' : 'light'}
                resetKey={turnstileResetKey}
                onTokenChange={setTurnstileToken}
              />

              <button
                type="submit"
                disabled={submitting || (!isLogin && usernameCheck.available === false)}
                className="w-full py-2.5 rounded-xl text-white font-bold text-sm shadow-lg product-btn-view cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Đang xử lý...' : isLogin ? 'ĐĂNG NHẬP NGAY' : 'ĐĂNG KÝ TÀI KHOẢN'}
              </button>

              <div className="text-center text-xs text-slate-500 pt-1">
                {isLogin ? 'Chưa có tài khoản?' : 'Đã có tài khoản?'}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    openAuthModal(isLogin ? 'register' : 'login');
                  }}
                  className="text-[var(--primary-color)] font-bold hover:underline cursor-pointer"
                >
                  {isLogin ? 'Tạo tài khoản ngay' : 'Đăng nhập'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
