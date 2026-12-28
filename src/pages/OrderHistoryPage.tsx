import React, { useEffect, useState } from 'react';
import { Copy, Check, Lock } from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';

interface OrderItem {
  id: number;
  order_code: string;
  product_name: string;
  account_type?: string;
  price: number;
  status: string;
  created_at: string;
  stock_label: string;
  account_data: string;
}

export const OrderHistoryPage: React.FC = () => {
  const { user, openAuthModal, pushToast } = useApp();
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ orders: OrderItem[] }>('/api/user/orders')
      .then((res) => setOrders(res.orders))
      .catch(() => {});
  }, [user]);

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-2xl p-10 text-center space-y-4 border border-slate-200 dark:border-slate-700 font-body">
        <Lock className="w-10 h-10 mx-auto text-slate-400" />
        <p className="text-sm text-slate-500">Vui lòng đăng nhập để xem lịch sử mua tài khoản.</p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-6 py-2.5 rounded-xl bg-[var(--primary-color)] text-white font-bold text-sm cursor-pointer"
        >
          Đăng nhập ngay
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase">
          LỊCH SỬ MUA TÀI KHOẢN
        </h1>
        <div className="category-underline" />
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-900 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Mã đơn</th>
                <th className="px-4 py-3">Sản phẩm</th>
                <th className="px-4 py-3">Giá</th>
                <th className="px-4 py-3">Thông tin tài khoản</th>
                <th className="px-4 py-3">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-bold text-[var(--primary-color)]">{o.order_code}</td>
                  <td className="px-4 py-3 font-semibold">
                    <div className="flex items-center gap-1.5">
                      <span>{o.product_name}</span>
                      {o.account_type && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                          {o.account_type === 'tui_mu' ? 'TÚI MÙ' : o.account_type}
                        </span>
                      )}
                    </div>
                    {o.stock_label && (
                      <div className="text-xs text-slate-400">{o.stock_label}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-bold text-red-600 dark:text-red-400">
                    {formatVnd(o.price)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <code className="px-2.5 py-1 rounded bg-slate-900 text-emerald-300 text-xs break-all">
                        {o.account_data || 'Đang cập nhật'}
                      </code>
                      {o.account_data && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(o.account_data);
                            setCopiedId(o.id);
                            pushToast('success', 'Đã sao chép thông tin tài khoản!');
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 cursor-pointer shrink-0"
                          title="Sao chép"
                        >
                          {copiedId === o.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                    {new Date(o.created_at).toLocaleString('vi-VN')}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                    Bạn chưa có đơn hàng nào.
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
