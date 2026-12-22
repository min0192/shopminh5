import React, { useEffect, useState } from 'react';
import {
  Landmark,
  DollarSign,
  Info,
  CheckCircle2,
  Clock,
  XCircle,
  QrCode,
  Copy,
  Check,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';

interface DepositRow {
  id: number;
  method: 'bank' | 'card' | 'perfect_money';
  amount: number;
  usd_amount: number | null;
  transfer_code: string;
  expires_at: string | null;
  detail_masked: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  admin_note: string;
  created_at: string;
}

interface BankQrData {
  depositId: number;
  bankName: string;
  bankBin: string;
  accountNo: string;
  accountName: string;
  amount: number;
  transferCode: string;
  expiresAt: string;
  qrUrl: string;
}

const QUICK_AMOUNTS = [50000, 100000, 200000, 500000, 1000000, 2000000];

export const DepositPage: React.FC = () => {
  const { user, settings, openAuthModal, pushToast, refreshAuth } = useApp();
  const [tab, setTab] = useState<'bank' | 'pm'>('bank');
  const [deposits, setDeposits] = useState<DepositRow[]>([]);

  // Bank QR state
  const [bankAmount, setBankAmount] = useState('100000');
  const [activeQr, setActiveQr] = useState<BankQrData | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [expiredNotice, setExpiredNotice] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  // PM state
  const [usdAmount, setUsdAmount] = useState('10');
  const [batchCode, setBatchCode] = useState('');
  const [senderAccount, setSenderAccount] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function loadDeposits() {
    if (!user) return;
    try {
      const res = await apiFetch<{ deposits: DepositRow[] }>('/api/user/deposits');
      setDeposits(res.deposits);
      // If active QR just got approved, refresh user balance!
      if (activeQr) {
        const currentRow = res.deposits.find((d) => d.id === activeQr.depositId);
        if (currentRow && currentRow.status === 'approved') {
          setActiveQr(null);
          await refreshAuth();
          pushToast('success', `Nạp thành công ${formatVnd(currentRow.amount)} vào số dư!`);
        }
      }
    } catch {
      // ignore
    }
  }

  async function loadActiveQr() {
    if (!user) return;
    try {
      const res = await apiFetch<{ activeQr: BankQrData | null }>('/api/user/deposits/active-qr');
      if (res.activeQr) {
        setActiveQr(res.activeQr);
        setExpiredNotice(false);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!user) {
      setActiveQr(null);
      setDeposits([]);
      return;
    }
    loadDeposits();
    loadActiveQr();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Countdown timer for 20-minute QR expiry + polling for approval
  useEffect(() => {
    if (!activeQr) {
      setSecondsLeft(0);
      return;
    }

    const updateTimer = () => {
      const diffSec = Math.floor((new Date(activeQr.expiresAt).getTime() - Date.now()) / 1000);
      if (diffSec <= 0) {
        setSecondsLeft(0);
        const expiredId = activeQr.depositId;
        setActiveQr(null);
        setExpiredNotice(true);
        apiFetch(`/api/user/deposits/bank-qr/${expiredId}/expire`, { method: 'POST' })
          .then(() => loadDeposits())
          .catch(() => {});
      } else {
        setSecondsLeft(diffSec);
      }
    };

    updateTimer();
    const tick = setInterval(updateTimer, 1000);
    const poll = setInterval(() => {
      loadDeposits();
    }, 5000);

    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQr]);

  async function handleGenerateQr(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!user) return openAuthModal('login');
    const numAmount = Math.round(Number(bankAmount) || 0);
    setSubmitting(true);
    setExpiredNotice(false);
    try {
      const res = await apiFetch<{ qr: BankQrData }>('/api/user/deposits/bank-qr', {
        method: 'POST',
        body: JSON.stringify({ amount: numAmount }),
      });
      setActiveQr(res.qr);
      pushToast('success', 'Đã tạo mã QR chuyển khoản! Hiệu lực trong 20 phút.');
      loadDeposits();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Không thể tạo mã QR.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitPM(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return openAuthModal('login');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/user/deposits/perfect-money', {
        method: 'POST',
        body: JSON.stringify({ usdAmount: Number(usdAmount), batchCode, senderAccount }),
      });
      pushToast('success', res.message);
      setBatchCode('');
      loadDeposits();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi gửi giao dịch Perfect Money.');
    } finally {
      setSubmitting(false);
    }
  }

  function copyValue(key: string, val: string) {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    pushToast('success', 'Đã sao chép!');
    setTimeout(() => setCopiedKey(''), 1500);
  }

  const usdRate = Number(settings.pm_usd_rate || 25000);
  const minDeposit = Number(settings.min_deposit_vnd || 10000);
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-6 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase">
          NẠP TIỀN VÀO TÀI KHOẢN
        </h1>
        <div className="category-underline" />
      </div>

      {/* Policy Notice */}
      <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-start gap-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
        <Info className="w-5 h-5 text-[var(--primary-color)] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p>
            <strong>Quy định nạp tiền:</strong> Số tiền nạp tối thiểu là{' '}
            <strong>{formatVnd(minDeposit)}</strong>. Mỗi mã QR chuyển khoản có hiệu lực{' '}
            <strong>20 phút</strong> với nội dung riêng biệt — vui lòng chuyển đúng số tiền và đúng nội dung.
          </p>
          <p>Tiền nạp vào shop chỉ sử dụng để mua hàng trên hệ thống, không hoàn/rút ra ngoài.</p>
        </div>
      </div>

      {/* Tabs: Ngân hàng Việt Nam (VietQR) & Perfect Money */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setTab('bank')}
            className={`py-3.5 px-4 font-nav font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
              tab === 'bank'
                ? 'bg-[var(--primary-color)] text-white'
                : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'
            }`}
          >
            <Landmark className="w-4 h-4" /> NGÂN HÀNG (VIETQR)
          </button>
          <button
            type="button"
            onClick={() => setTab('pm')}
            className={`py-3.5 px-4 font-nav font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
              tab === 'pm'
                ? 'bg-[var(--primary-color)] text-white'
                : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'
            }`}
          >
            <DollarSign className="w-4 h-4" /> PERFECT MONEY (USD)
          </button>
        </div>

        <div className="p-5 sm:p-7">
          {tab === 'bank' ? (
            <div className="max-w-3xl mx-auto space-y-6">
              {/* Amount Input + Nhận QR button */}
              <form onSubmit={handleGenerateQr} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase mb-1.5 text-slate-600 dark:text-slate-300">
                    Nhập số tiền muốn nạp (VNĐ)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="number"
                      min={minDeposit}
                      step={1000}
                      required
                      value={bankAmount}
                      onChange={(e) => setBankAmount(e.target.value)}
                      placeholder="Ví dụ: 100000"
                      className="flex-1 px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-base font-bold text-[var(--primary-color)]"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-6 py-3 rounded-xl text-white font-bold text-sm product-btn-view flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      <QrCode className="w-4 h-4" />
                      {submitting
                        ? 'Đang tạo QR...'
                        : activeQr
                        ? 'Tạo QR mới'
                        : 'Nhận QR chuyển khoản'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {QUICK_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setBankAmount(String(amt))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        Number(bankAmount) === amt
                          ? 'border-[var(--primary-color)] bg-blue-50 dark:bg-blue-950/60 text-[var(--primary-color)]'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {formatVnd(amt)}
                    </button>
                  ))}
                </div>
              </form>

              {/* Expired Notice */}
              {expiredNotice && !activeQr && (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-900 dark:text-amber-200">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Mã QR chuyển khoản đã hết hạn (quá 20 phút)!</strong>
                      <p className="text-xs mt-0.5">
                        Vui lòng bấm nút <strong>Nhận QR chuyển khoản</strong> để tạo mã QR và nội dung chuyển khoản mới.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGenerateQr()}
                    className="px-4 py-2 rounded-xl bg-[var(--primary-color)] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Tạo QR mới
                  </button>
                </div>
              )}

              {/* Active VietQR Panel */}
              {activeQr && (
                <div className="rounded-2xl border-2 border-[var(--primary-color)] bg-slate-50/70 dark:bg-slate-900/70 p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                  {/* Left: QR Image + 20-min Countdown */}
                  <div className="md:col-span-5 flex flex-col items-center space-y-3">
                    <div className="px-3 py-1 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-300 text-xs font-extrabold flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Hết hạn sau: {mins}:{secs}
                    </div>
                    <div className="bg-white p-3 rounded-2xl shadow-md border border-slate-200">
                      <img
                        src={activeQr.qrUrl}
                        alt={`QR chuyển khoản ${activeQr.bankName}`}
                        className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
                      />
                    </div>
                    <p className="text-[11px] text-center text-slate-500">
                      Mở app ngân hàng bất kỳ, quét mã QR để điền sẵn STK, số tiền & nội dung.
                    </p>
                  </div>

                  {/* Right: Bank Details */}
                  <div className="md:col-span-7 space-y-3 text-sm">
                    <h3 className="font-nav font-extrabold text-base uppercase text-[var(--primary-color)]">
                      THÔNG TIN CHUYỂN KHOẢN
                    </h3>

                    <div className="space-y-2.5">
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-400">Ngân hàng</div>
                          <div className="font-bold">{activeQr.bankName}</div>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-400">Tên chủ tài khoản</div>
                          <div className="font-bold uppercase">{activeQr.accountName}</div>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-400">Số tài khoản</div>
                          <div className="font-extrabold text-base text-[var(--primary-color)]">
                            {activeQr.accountNo}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue('stk', activeQr.accountNo)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'stk' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          Copy
                        </button>
                      </div>

                      <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-400">Số tiền</div>
                          <div className="font-extrabold text-base text-red-600">
                            {formatVnd(activeQr.amount)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue('amt', String(activeQr.amount))}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'amt' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          Copy
                        </button>
                      </div>

                      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                            Nội dung chuyển khoản (Bắt buộc nhập chính xác)
                          </div>
                          <div className="font-mono font-extrabold text-lg text-red-600 dark:text-amber-300">
                            {activeQr.transferCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue('code', activeQr.transferCode)}
                          className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          Copy
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={submitPM} className="max-w-xl mx-auto space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-1 text-xs sm:text-sm">
                <div>
                  Ví Perfect Money nhận tiền:{' '}
                  <strong className="text-red-600 dark:text-amber-300">
                    {settings.pm_account || 'U12345678'}
                  </strong>
                </div>
                <div>
                  Tỉ giá quy đổi: <strong>1 USD = {formatVnd(usdRate)}</strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1">Số tiền đã chuyển (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.5"
                    required
                    value={usdAmount}
                    onChange={(e) => setUsdAmount(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                  <div className="text-[11px] text-emerald-600 font-semibold mt-1">
                    Quy đổi dự kiến: {formatVnd(Math.round((Number(usdAmount) || 0) * usdRate))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Tài khoản PM gửi (U...)</label>
                  <input
                    type="text"
                    value={senderAccount}
                    onChange={(e) => setSenderAccount(e.target.value)}
                    placeholder="Ví dụ: U8812345"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Mã giao dịch (Batch / Payment ID)</label>
                <input
                  type="text"
                  required
                  value={batchCode}
                  onChange={(e) => setBatchCode(e.target.value)}
                  placeholder="Nhập mã giao dịch Perfect Money..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl text-white font-bold text-sm product-btn-view cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Đang ghi nhận...' : 'XÁC NHẬN ĐÃ CHUYỂN PERFECT MONEY'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* User Deposit History */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 font-nav font-bold">
          LỊCH SỬ NẠP TIỀN CỦA BẠN
        </div>
        {!user ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Vui lòng{' '}
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="text-[var(--primary-color)] font-bold underline cursor-pointer"
            >
              đăng nhập
            </button>{' '}
            để xem lịch sử nạp tiền.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-900 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Phương thức</th>
                  <th className="px-4 py-3">Nội dung / Chi tiết</th>
                  <th className="px-4 py-3">Số tiền</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {deposits.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-semibold">
                      {d.method === 'bank'
                        ? 'Ngân hàng (VietQR)'
                        : d.method === 'perfect_money'
                        ? 'Perfect Money'
                        : 'Thẻ cào'}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono">
                      {d.transfer_code || d.detail_masked}
                    </td>
                    <td className="px-4 py-3 font-bold text-[var(--primary-color)]">
                      {formatVnd(d.amount)}
                    </td>
                    <td className="px-4 py-3">
                      {d.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Đã duyệt
                        </span>
                      ) : d.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">
                          <XCircle className="w-3.5 h-3.5" /> Từ chối
                        </span>
                      ) : d.status === 'expired' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-200 text-slate-600">
                          <Clock className="w-3.5 h-3.5" /> Hết hạn
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700">
                          <Clock className="w-3.5 h-3.5" /> Chờ duyệt
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{d.created_at}</td>
                  </tr>
                ))}
                {deposits.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Chưa có yêu cầu nạp nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
