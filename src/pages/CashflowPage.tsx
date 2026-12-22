import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';

interface TxRow {
  id: number;
  amount: number;
  note: string;
  balance_after: number;
  created_at: string;
}

export const CashflowPage: React.FC = () => {
  const { user, openAuthModal } = useApp();
  const [rows, setRows] = useState<TxRow[]>([]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ transactions: TxRow[] }>('/api/user/transactions')
      .then((res) => setRows(res.transactions))
      .catch(() => {});
  }, [user]);

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-2xl p-10 text-center space-y-4 border border-slate-200 dark:border-slate-700 font-body">
        <Lock className="w-10 h-10 mx-auto text-slate-400" />
        <p className="text-sm text-slate-500">Vui lòng đăng nhập để xem biến động số dư.</p>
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

  return (
    <div className="space-y-5 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase">
          BIẾN ĐỘNG SỐ DƯ (DÒNG TIỀN)
        </h1>
        <div className="category-underline" />
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-900 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Nội dung giao dịch</th>
                <th className="px-4 py-3">Biến động</th>
                <th className="px-4 py-3">Số dư sau</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{r.created_at}</td>
                  <td className="px-4 py-3 font-medium">{r.note}</td>
                  <td
                    className={`px-4 py-3 font-extrabold whitespace-nowrap ${
                      r.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {r.amount >= 0 ? '+' : ''}
                    {formatVnd(r.amount)}
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {formatVnd(r.balance_after)}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                    Chưa có phát sinh giao dịch nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
