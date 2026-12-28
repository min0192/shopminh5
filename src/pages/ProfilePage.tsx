import React, { useState } from 'react';
import { UserCircle, KeyRound, ShieldCheck, Copy } from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';

export const ProfilePage: React.FC = () => {
  const { user, openAuthModal, pushToast } = useApp();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-2xl p-10 text-center space-y-4 border border-slate-200 dark:border-slate-700 font-body">
        <UserCircle className="w-12 h-12 mx-auto text-slate-400" />
        <p className="text-sm text-slate-500">Vui lòng đăng nhập để xem hồ sơ cá nhân.</p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-6 py-2.5 rounded-xl bg-[var(--primary-color)] text-white font-bold text-sm cursor-pointer"
        >
          Đăng nhập
        </button>
      </div>
    );
  }

  async function handleChangePass(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      return pushToast('error', 'Mật khẩu xác nhận không khớp.');
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      pushToast('success', res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase">
          HỒ SƠ TÀI KHOẢN
        </h1>
        <div className="category-underline" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-700">
            <div className="w-12 h-12 rounded-2xl bg-[var(--primary-color)] text-white flex items-center justify-center font-bold text-lg">
              {user.username.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h2 className="text-lg font-extrabold font-nav">{user.username}</h2>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                <ShieldCheck className="w-3.5 h-3.5" />
                {user.role === 'admin'
                  ? 'Quản trị viên'
                  : user.role === 'ctv'
                  ? 'Cộng tác viên'
                  : 'Thành viên chính thức'}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-700">
              <span className="text-slate-500">Email:</span>
              <span className="font-semibold">{user.email || 'Chưa cập nhật'}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-700">
              <span className="text-slate-500">Số dư khả dụng:</span>
              <span className="font-extrabold text-[var(--primary-color)]">{formatVnd(user.balance)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-700">
              <span className="text-slate-500">Hoa hồng tiếp thị:</span>
              <span className="font-bold text-emerald-600">{formatVnd(user.commission_balance)}</span>
            </div>
            <div className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-slate-700">
              <span className="text-slate-500">Mã giới thiệu:</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(user.ref_code);
                  pushToast('success', 'Đã sao chép mã giới thiệu!');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 font-bold text-xs cursor-pointer"
              >
                {user.ref_code} <Copy className="w-3 h-3" />
              </button>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500">Ngày tham gia:</span>
              <span className="text-xs">{user.created_at}</span>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 p-6 space-y-4">
          <div className="flex items-center gap-2 font-nav font-bold text-lg">
            <KeyRound className="w-5 h-5 text-[var(--primary-color)]" />
            ĐỔI MẬT KHẨU
          </div>
          <form onSubmit={handleChangePass} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold mb-1">Mật khẩu hiện tại</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Mật khẩu mới (tối thiểu 6 ký tự)</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Xác nhận mật khẩu mới</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl text-white font-bold text-sm product-btn-view cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Đang cập nhật...' : 'CẬP NHẬT MẬT KHẨU'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
