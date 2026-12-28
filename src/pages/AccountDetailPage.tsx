import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Star,
  CreditCard,
  ShieldCheck,
  AlertTriangle,
  Copy,
  Check,
  X,
  MessageCircle,
  Wallet,
  ZoomIn,
} from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';
import { AccountCard, AccountCardData, ACCOUNT_TYPE_LABELS } from '../components/AccountCard';

interface AccountDetail extends AccountCardData {
  product_id: number;
  product_name: string;
  product_slug: string;
  group_name: string;
  can_change_password: number;
  status: string;
}

interface PurchaseSuccess {
  orderCode: string;
  itemCode?: string;
  accountType?: string;
  price: number;
  newBalance: number;
  accountData: string;
  message: string;
}

interface InsufficientInfo {
  required: number;
  balance: number;
  shortfall: number;
  zaloLink: string;
}

export const AccountDetailPage: React.FC = () => {
  const { slug, accountId } = useParams();
  const navigate = useNavigate();
  const { user, settings, openAuthModal, refreshAuth, pushToast, setLoading } = useApp();

  const [account, setAccount] = useState<AccountDetail | null>(null);
  const [recommendations, setRecommendations] = useState<AccountCardData[]>([]);
  const [priceRange, setPriceRange] = useState<{ minPrice: number; maxPrice: number } | null>(null);
  const [error, setError] = useState('');

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [buying, setBuying] = useState(false);
  const [insufficient, setInsufficient] = useState<InsufficientInfo | null>(null);
  const [successResult, setSuccessResult] = useState<PurchaseSuccess | null>(null);
  const [copied, setCopied] = useState(false);

  async function loadAccount() {
    if (!accountId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        account: AccountDetail;
        recommendations: AccountCardData[];
        priceRange: { minPrice: number; maxPrice: number };
      }>(`/api/store/accounts/${accountId}`);
      setAccount(res.account);
      setRecommendations(res.recommendations);
      setPriceRange(res.priceRange);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tìm thấy tài khoản.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    loadAccount();
    setInsufficient(null);
    setSuccessResult(null);
    setCheckoutOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  function openCheckout() {
    if (!account) return;
    if (!user) {
      openAuthModal('login');
      return;
    }
    setInsufficient(null);
    setCheckoutOpen(true);
  }

  async function confirmCheckout() {
    if (!account || !user) return;
    setBuying(true);
    setInsufficient(null);
    try {
      const res = await fetch('/api/user/purchase', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': document.cookie.match(/csrf_token=([^;]+)/)?.[1] || '',
        },
        credentials: 'include',
        body: JSON.stringify({
          productId: account.product_id,
          stockItemId: account.id,
        }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = (await res.json()) as any;
      if (!res.ok) {
        if (data.insufficientBalance) {
          setInsufficient({
            required: data.required,
            balance: data.balance,
            shortfall: data.shortfall,
            zaloLink: data.zaloLink || settings.zalo_link || 'https://zalo.me/0855809219',
          });
          return;
        }
        throw new Error(data.error || 'Thanh toán thất bại.');
      }
      setSuccessResult(data);
      setCheckoutOpen(false);
      await refreshAuth();
      await loadAccount();
      pushToast('success', data.message);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi thanh toán.');
    } finally {
      setBuying(false);
    }
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-2xl p-8 text-center space-y-4 border border-slate-200 dark:border-slate-700 font-body">
        <p className="text-red-500 font-bold">{error}</p>
        <Link to="/home" className="inline-flex items-center gap-2 text-sm text-[var(--primary-color)] font-bold">
          <ArrowLeft className="w-4 h-4" /> Về trang chủ
        </Link>
      </div>
    );
  }

  if (!account) {
    return <div className="py-16 text-center text-sm text-slate-500 font-body">Đang tải chi tiết tài khoản...</div>;
  }

  const noteBadges = (account.note || 'Thông tin Đổi được Mật khẩu và số điện thoại')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  const [credUser, credPass] = (successResult?.accountData || '').split('|');
  const zaloUrl = insufficient?.zaloLink || settings.zalo_link || 'https://zalo.me/0855809219';
  const currentBalance = user?.balance ?? 0;
  const isBalanceEnough = currentBalance >= account.price;

  return (
    <div className="space-y-8 font-body">
      <div className="flex items-center justify-between">
        <Link
          to={`/tai-khoan/${slug || account.product_slug}`}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-[var(--primary-color)]"
        >
          <ArrowLeft className="w-4 h-4" /> Quay lại {account.product_name}
        </Link>
      </div>

      {/* Main Account Detail Card (Image 3 layout) */}
      <section className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 p-4 sm:p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left: Clickable High-Res Screenshot */}
          <div className="lg:col-span-6">
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="relative w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-md group cursor-zoom-in block bg-slate-950"
            >
              <img
                src={account.preview_image || '/art/demo-acc.jpg'}
                alt={`Chi tiết tài khoản #${account.item_code}`}
                className="w-full h-auto object-contain group-hover:scale-[1.02] transition-transform duration-300"
              />
              <span className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-black/70 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm">
                <ZoomIn className="w-3.5 h-3.5" /> Ấn vào ảnh để phóng to
              </span>
            </button>
          </div>

          {/* Right: Centered Info, Price, Blue Badges, Thanh Toán Button */}
          <div className="lg:col-span-6 flex flex-col items-center text-center space-y-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold font-nav text-slate-900 dark:text-white">
                Chi Tiết Tài khoản{' '}
                <span className="text-red-600 underline decoration-blue-600 decoration-2 underline-offset-4">
                  #{account.item_code}
                </span>
              </h1>
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300 mt-2">
                {account.product_name} • Loại:{' '}
                <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-[var(--primary-color)] dark:text-blue-300 text-xs font-extrabold">
                  {ACCOUNT_TYPE_LABELS[account.account_type] || account.account_type}
                </span>
              </p>
              <div className="text-xs text-slate-500 mt-1">
                Rank: <strong>{account.rank_info}</strong> • Tướng:{' '}
                <strong>{account.champions_count}</strong> • Trang phục:{' '}
                <strong>{account.skins_count}</strong>
              </div>
            </div>

            <div className="text-2xl sm:text-3xl font-extrabold text-[#0944f6] dark:text-blue-400">
              Giá: {formatVnd(account.price)}
            </div>

            {/* Blue Star Feature Badges (Image 3 style) */}
            <div className="flex flex-wrap justify-center gap-2.5 max-w-xl">
              {noteBadges.map((text, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0967f6] text-white text-xs font-semibold shadow-sm"
                >
                  <Star className="w-3.5 h-3.5 shrink-0" />
                  <span>{text}</span>
                </span>
              ))}
            </div>

            {/* Thanh Toán Button */}
            {account.status === 'available' ? (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={openCheckout}
                  className="px-8 py-3 rounded-xl bg-slate-950 hover:bg-slate-900 text-white font-bold text-sm inline-flex items-center gap-2.5 shadow-xl border-2 border-purple-500/70 hover:border-blue-500 transition cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Thanh Toán</span>
                </button>
              </div>
            ) : (
              <div className="px-6 py-2.5 rounded-xl bg-red-100 text-red-700 font-bold text-sm">
                Tài khoản này đã được bán
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Recommended Accounts (+/- 50% Price Range) */}
      <section className="space-y-4">
        <div className="text-center">
          <h2 className="category-name text-xl sm:text-2xl font-extrabold font-nav uppercase">
            ĐỀ XUẤT TÀI KHOẢN TƯƠNG ĐƯƠNG (±50% GIÁ TRỊ)
          </h2>
          {priceRange && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Khoảng giá đề xuất từ <strong>{formatVnd(priceRange.minPrice)}</strong> đến{' '}
              <strong>{formatVnd(priceRange.maxPrice)}</strong>
            </p>
          )}
          <div className="category-underline" />
        </div>

        {recommendations.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
            {recommendations.map((rec) => (
              <AccountCard
                key={rec.id}
                item={rec}
                productSlug={rec.product_slug || slug || account.product_slug}
              />
            ))}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-800 rounded-xl p-6 text-center text-sm text-slate-500 border border-slate-200 dark:border-slate-700">
            Hiện chưa có tài khoản nào khác trong tầm giá ±50% để đề xuất.
          </div>
        )}
      </section>

      {/* Image Full-Screen Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="fixed top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={account.preview_image || '/art/demo-acc.jpg'}
            alt={`Phóng to tài khoản #${account.item_code}`}
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Checkout Modal with Balance Verification + "Liên hệ trả góp" Zalo CTA */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4">
          <div className="swal2-popup w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold font-nav uppercase">
                CHECKOUT THANH TOÁN
              </h3>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã tài khoản:</span>
                <strong>#{account.item_code}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Loại tài khoản:</span>
                <strong>{ACCOUNT_TYPE_LABELS[account.account_type] || account.account_type}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Giá thanh toán:</span>
                <strong className="text-red-600">{formatVnd(account.price)}</strong>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
                <span className="text-slate-500">Số dư hiện tại:</span>
                <strong className={isBalanceEnough ? 'text-emerald-600' : 'text-red-600'}>
                  {formatVnd(currentBalance)}
                </strong>
              </div>
            </div>

            {(!isBalanceEnough || insufficient) ? (
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 flex items-start gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Số dư của bạn không đủ để thanh toán!</p>
                    <p className="mt-1">
                      Bạn còn thiếu{' '}
                      <strong className="text-red-600">
                        {formatVnd(insufficient?.shortfall ?? account.price - currentBalance)}
                      </strong>
                      . Vui lòng nạp thêm tiền hoặc liên hệ chủ shop để được hỗ trợ trả góp 50% nhận acc chơi trước.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href={zaloUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-4 rounded-xl bg-[#0068ff] hover:bg-blue-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Liên hệ trả góp
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutOpen(false);
                      navigate('/nap-tien');
                    }}
                    className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer"
                  >
                    <Wallet className="w-4 h-4" />
                    Nạp thêm tiền
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 font-bold text-sm cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={buying}
                  onClick={confirmCheckout}
                  className="flex-1 py-2.5 rounded-xl text-white font-bold text-sm product-btn-view cursor-pointer disabled:opacity-60"
                >
                  {buying ? 'Đang xử lý...' : 'XÁC NHẬN THANH TOÁN'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Success Screen Showing tài khoản|mật khẩu */}
      {successResult && (
        <div className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4">
          <div className="swal2-popup w-full max-w-lg bg-white dark:bg-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 border-2 border-emerald-400">
            <div className="text-center space-y-1">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-extrabold font-nav text-emerald-600">
                THANH TOÁN THÀNH CÔNG!
              </h3>
              <p className="text-xs text-slate-500">
                Mã đơn: <strong>{successResult.orderCode}</strong> • Số dư còn lại:{' '}
                <strong>{formatVnd(successResult.newBalance)}</strong>
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 text-emerald-300 font-mono text-xs sm:text-sm space-y-3">
              <div className="text-slate-400 text-[11px] uppercase">
                Thông tin tài khoản|mật khẩu của bạn:
              </div>
              <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-amber-300 font-bold break-all select-all">
                {successResult.accountData}
              </div>
              {credUser && credPass && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded bg-slate-800">
                    <div className="text-slate-400 text-[10px]">Tài khoản</div>
                    <div className="font-bold text-white break-all">{credUser}</div>
                  </div>
                  <div className="p-2 rounded bg-slate-800">
                    <div className="text-slate-400 text-[10px]">Mật khẩu</div>
                    <div className="font-bold text-white break-all">{credPass}</div>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(successResult.accountData);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-sans font-bold cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Đã sao chép tài khoản|mật khẩu' : 'Sao chép tài khoản|mật khẩu'}
              </button>
            </div>

            <div className="flex gap-2.5">
              <Link
                to="/lich-su-mua/loai-1"
                className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-center font-bold text-sm"
              >
                Xem Lịch Sử Mua
              </Link>
              <button
                type="button"
                onClick={() => setSuccessResult(null)}
                className="flex-1 py-2.5 rounded-xl bg-[var(--primary-color)] text-white font-bold text-sm cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
