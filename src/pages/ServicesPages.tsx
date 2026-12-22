import React, { useEffect, useState } from 'react';
import { Copy, Share2, Gift, Wrench, Package, Lock } from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';

function RequireLoginBox() {
  const { openAuthModal } = useApp();
  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl p-10 text-center space-y-4 border border-slate-200 dark:border-slate-700 font-body">
      <Lock className="w-10 h-10 mx-auto text-slate-400" />
      <p className="text-sm text-slate-500">Vui lòng đăng nhập để sử dụng tính năng này.</p>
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

export const AffiliatePage: React.FC = () => {
  const { user, pushToast } = useApp();
  const [data, setData] = useState<{
    refCode: string;
    commissionBalance: number;
    ratePercent: number;
    referrals: Array<{ id: number; username: string; created_at: string }>;
    payouts: Array<{ id: number; amount: number; receive_info: string; status: string; created_at: string }>;
  } | null>(null);
  const [amount, setAmount] = useState('50000');
  const [receiveInfo, setReceiveInfo] = useState('Quy đổi về số dư shop');

  async function load() {
    if (!user) return;
    const res = await apiFetch<typeof data>('/api/user/affiliate');
    setData(res);
  }

  useEffect(() => {
    load().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (!user) return <RequireLoginBox />;

  async function requestPayout(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/user/affiliate/payout', {
        method: 'POST',
        body: JSON.stringify({ amount: Number(amount), receiveInfo }),
      });
      pushToast('success', res.message);
      load();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi rút hoa hồng.');
    }
  }

  const refUrl = `${window.location.origin}/home?ref=${data?.refCode || user.ref_code}`;

  return (
    <div className="space-y-6 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase">
          TIẾP THỊ LIÊN KẾT ({data?.ratePercent ?? 5}% HOA HỒNG)
        </h1>
        <div className="category-underline" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow">
          <div className="text-xs text-slate-500">Số dư hoa hồng</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">
            {formatVnd(data?.commissionBalance || 0)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow">
          <div className="text-xs text-slate-500">Thành viên đã giới thiệu</div>
          <div className="text-2xl font-extrabold text-[var(--primary-color)] mt-1">
            {data?.referrals.length || 0}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow">
          <div className="text-xs text-slate-500 mb-1.5">Link giới thiệu của bạn</div>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={refUrl}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(refUrl);
                pushToast('success', 'Đã sao chép link giới thiệu!');
              }}
              className="p-2 rounded-lg bg-[var(--primary-color)] text-white cursor-pointer"
            >
              <Copy className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form
          onSubmit={requestPayout}
          className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow space-y-3"
        >
          <h3 className="font-nav font-bold flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[var(--primary-color)]" /> YÊU CẦU RÚT HOA HỒNG
          </h3>
          <div>
            <label className="block text-xs font-bold mb-1">Số tiền muốn rút (tối thiểu 20.000 ₫)</label>
            <input
              type="number"
              min={20000}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Hình thức nhận</label>
            <input
              type="text"
              value={receiveInfo}
              onChange={(e) => setReceiveInfo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl text-white font-bold text-sm product-btn-view cursor-pointer"
          >
            GỬI YÊU CẦU RÚT
          </button>
        </form>

        <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow space-y-3">
          <h3 className="font-nav font-bold">LỊCH SỬ RÚT HOA HỒNG</h3>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {(data?.payouts || []).map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold">{formatVnd(p.amount)}</div>
                  <div className="text-slate-400">{p.receive_info}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-bold uppercase">
                  {p.status}
                </span>
              </div>
            ))}
            {data?.payouts.length === 0 && (
              <div className="text-xs text-slate-400 text-center py-6">Chưa có yêu cầu rút nào.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ServiceOrdersPage: React.FC = () => {
  const { user } = useApp();
  const [orders, setOrders] = useState<
    Array<{
      id: number;
      order_code: string;
      product_name: string;
      target_info: string;
      price: number;
      status: string;
      admin_note: string;
      created_at: string;
    }>
  >([]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ orders: typeof orders }>('/api/user/service-orders')
      .then((res) => setOrders(res.orders))
      .catch(() => {});
  }, [user]);

  if (!user) return <RequireLoginBox />;

  return (
    <div className="space-y-5 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase flex items-center justify-center gap-2">
          <Wrench className="w-6 h-6 text-[var(--primary-color)]" /> ĐƠN HÀNG DỊCH VỤ
        </h1>
        <div className="category-underline" />
      </div>
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-900 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Mã đơn</th>
              <th className="px-4 py-3">Dịch vụ</th>
              <th className="px-4 py-3">Thông tin nhận</th>
              <th className="px-4 py-3">Giá</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3">Ghi chú</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="px-4 py-3 font-bold text-[var(--primary-color)]">{o.order_code}</td>
                <td className="px-4 py-3 font-semibold">{o.product_name}</td>
                <td className="px-4 py-3 text-xs">{o.target_info}</td>
                <td className="px-4 py-3 font-bold">{formatVnd(o.price)}</td>
                <td className="px-4 py-3">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 uppercase">
                    {o.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-500">{o.admin_note || '-'}</td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Chưa có đơn hàng dịch vụ nào.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ItemOrdersPage: React.FC<{ mode: 'orders' | 'logs' }> = ({ mode }) => {
  const { user } = useApp();
  const [data, setData] = useState<{
    orders: Array<{
      id: number;
      order_code: string;
      product_name: string;
      quantity: number;
      target_info: string;
      price: number;
      status: string;
      created_at: string;
    }>;
    logs: Array<{ id: number; item_name: string; change_qty: number; note: string; created_at: string }>;
  }>({ orders: [], logs: [] });

  useEffect(() => {
    if (!user) return;
    apiFetch<typeof data>('/api/user/item-orders')
      .then((res) => setData(res))
      .catch(() => {});
  }, [user]);

  if (!user) return <RequireLoginBox />;

  return (
    <div className="space-y-5 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase flex items-center justify-center gap-2">
          <Package className="w-6 h-6 text-[var(--primary-color)]" />{' '}
          {mode === 'orders' ? 'ĐƠN HÀNG VẬT PHẨM' : 'LỊCH SỬ BIẾN ĐỘNG VẬT PHẨM'}
        </h1>
        <div className="category-underline" />
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
        {mode === 'orders' ? (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-900 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Mã đơn</th>
                <th className="px-4 py-3">Vật phẩm</th>
                <th className="px-4 py-3">SL</th>
                <th className="px-4 py-3">Thông tin nhận</th>
                <th className="px-4 py-3">Giá</th>
                <th className="px-4 py-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {data.orders.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-bold text-[var(--primary-color)]">{o.order_code}</td>
                  <td className="px-4 py-3 font-semibold">{o.product_name}</td>
                  <td className="px-4 py-3">{o.quantity}</td>
                  <td className="px-4 py-3 text-xs">{o.target_info}</td>
                  <td className="px-4 py-3 font-bold">{formatVnd(o.price)}</td>
                  <td className="px-4 py-3">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 uppercase">
                      {o.status}
                    </span>
                  </td>
                </tr>
              ))}
              {data.orders.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Chưa có đơn hàng vật phẩm nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-900 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Tên vật phẩm</th>
                <th className="px-4 py-3">Số lượng</th>
                <th className="px-4 py-3">Nội dung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {data.logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 text-xs text-slate-500">{l.created_at}</td>
                  <td className="px-4 py-3 font-bold">{l.item_name}</td>
                  <td className="px-4 py-3 font-bold text-emerald-600">+{l.change_qty}</td>
                  <td className="px-4 py-3 text-xs">{l.note}</td>
                </tr>
              ))}
              {data.logs.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                    Chưa có lịch sử vật phẩm.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export const RewardWithdrawPage: React.FC<{ pool: 'old_warehouse' | 'game_reward' }> = ({ pool }) => {
  const { user, pushToast } = useApp();
  const [withdrawals, setWithdrawals] = useState<
    Array<{
      id: number;
      reward_name: string;
      target_info: string;
      status: string;
      admin_note: string;
      created_at: string;
    }>
  >([]);
  const [rewardName, setRewardName] = useState('');
  const [targetInfo, setTargetInfo] = useState('');

  async function load() {
    if (!user) return;
    const res = await apiFetch<{ withdrawals: typeof withdrawals }>(`/api/user/rewards?pool=${pool}`);
    setWithdrawals(res.withdrawals);
  }

  useEffect(() => {
    load().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, pool]);

  if (!user) return <RequireLoginBox />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/user/rewards', {
        method: 'POST',
        body: JSON.stringify({ poolType: pool, rewardName, targetInfo }),
      });
      pushToast('success', res.message);
      setRewardName('');
      setTargetInfo('');
      load();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi gửi yêu cầu.');
    }
  }

  return (
    <div className="space-y-6 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase flex items-center justify-center gap-2">
          <Gift className="w-6 h-6 text-[var(--primary-color)]" />{' '}
          {pool === 'old_warehouse' ? 'RÚT THƯỞNG (KHO CŨ)' : 'RÚT THƯỞNG TRÒ CHƠI'}
        </h1>
        <div className="category-underline" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form
          onSubmit={submit}
          className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow space-y-3"
        >
          <h3 className="font-nav font-bold">GỬI YÊU CẦU RÚT THƯỞNG</h3>
          <div>
            <label className="block text-xs font-bold mb-1">Phần thưởng muốn rút</label>
            <input
              type="text"
              required
              value={rewardName}
              onChange={(e) => setRewardName(e.target.value)}
              placeholder="Ví dụ: Gói 100 Quân Huy / Thẻ đổi tên..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">UID / Thông tin tài khoản nhận thưởng</label>
            <input
              type="text"
              required
              value={targetInfo}
              onChange={(e) => setTargetInfo(e.target.value)}
              placeholder="Nhập UID hoặc tên nhân vật..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl text-white font-bold text-sm product-btn-view cursor-pointer"
          >
            GỬI YÊU CẦU
          </button>
        </form>

        <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow space-y-3">
          <h3 className="font-nav font-bold">LỊCH SỬ YÊU CẦU</h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {withdrawals.map((w) => (
              <div
                key={w.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold">{w.reward_name}</div>
                  <div className="text-slate-400">{w.target_info}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold uppercase">
                  {w.status}
                </span>
              </div>
            ))}
            {withdrawals.length === 0 && (
              <div className="text-xs text-slate-400 text-center py-6">Chưa có yêu cầu nào.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
