import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Lock, User as UserIcon, Mail, KeyRound, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';

export const AuthModal: React.FC = () => {
  const { authModal, openAuthModal, refreshAuth, pushToast } = useApp();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [refCode, setRefCode] = useState('');
  const [remember, setRemember] = useState(true);
  const [showForgot, setShowForgot] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!authModal) return null;

  const isLogin = authModal === 'login';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (isLogin) {
        const res = await apiFetch<{ user: { role: 'member' | 'admin' }; redirectTo: string }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ username, password, remember }),
          }
        );
        await refreshAuth();
        pushToast('success', 'Đăng nhập thành công!');
        openAuthModal(null);
        if (res.user.role === 'admin') {
          navigate('/admin', { replace: true });
        }
      } else {
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ username, password, email, refCode }),
        });
        await refreshAuth();
        pushToast('success', 'Tạo tài khoản thành công!');
        openAuthModal(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Có lỗi xảy ra.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSocial(provider: string) {
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/auth/social-demo', {
        method: 'POST',
        body: JSON.stringify({ provider }),
      });
      await refreshAuth();
      pushToast('success', `Đăng nhập bằng ${provider} thành công!`);
      openAuthModal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi đăng nhập mạng xã hội.');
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
            <p className="text-xs text-white/80">Phân quyền tự động: Khách hàng & Quản trị viên</p>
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
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                Vì lý do bảo mật tài khoản số, vui lòng liên hệ trực tiếp Zalo hỗ trợ của shop kèm tên tài khoản và lịch sử nạp gần nhất để xác minh cấp lại mật khẩu.
              </div>
              <button
                type="button"
                onClick={() => setShowForgot(false)}
                className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 font-semibold text-sm cursor-pointer"
              >
                Quay lại đăng nhập
              </button>
            </div>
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
              </div>

              {!isLogin && (
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                    Email (không bắt buộc)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="email@example.com"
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
                      placeholder="Ví dụ: NEXUS01"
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
                    onClick={() => setShowForgot(true)}
                    className="text-[var(--primary-color)] hover:underline font-semibold cursor-pointer"
                  >
                    Quên mật khẩu?
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl text-white font-bold text-sm shadow-lg product-btn-view cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Đang xử lý...' : isLogin ? 'ĐĂNG NHẬP NGAY' : 'ĐĂNG KÝ TÀI KHOẢN'}
              </button>

              {isLogin && (
                <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-slate-900/80 border border-blue-200 dark:border-slate-700 text-[11px] flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-blue-600" /> Điền nhanh demo:
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUsername('member');
                        setPassword('123456');
                      }}
                      className="px-2 py-1 rounded bg-blue-600 text-white font-semibold hover:bg-blue-700 cursor-pointer"
                    >
                      Khách (member)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUsername('admin');
                        setPassword('admin123');
                      }}
                      className="px-2 py-1 rounded bg-violet-600 text-white font-semibold hover:bg-violet-700 cursor-pointer"
                    >
                      Admin (vào /admin)
                    </button>
                  </div>
                </div>
              )}

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-700" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="px-2 bg-white dark:bg-slate-800 text-slate-400">
                    Hoặc đăng nhập với
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSocial('Google')}
                  className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="w-4 h-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center font-bold">
                    G
                  </span>
                  Google
                </button>
                <button
                  type="button"
                  onClick={() => handleSocial('Facebook')}
                  className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] flex items-center justify-center font-bold">
                    f
                  </span>
                  Facebook
                </button>
              </div>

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
