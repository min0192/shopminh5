import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  AlertTriangle,
  Sparkles,
  Search,
  RotateCcw,
  MessageCircle,
  Wallet,
} from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';
import { AccountCard, AccountCardData } from '../components/AccountCard';
import { Pagination } from '../components/Pagination';

interface ProductDetail {
  id: number;
  group_name: string;
  name: string;
  slug: string;
  price: number;
  original_price: number;
  image: string;
  type: 'blind_bag' | 'account_select' | 'item' | 'service';
  account_type_default: 'reg' | 'log' | 'tui_mu';
  badge_text: string;
  can_change_password: number;
  description: string;
  sold_count: number;
  available_stock: number;
}

interface PurchaseResult {
  orderCode: string;
  label?: string;
  price?: number;
  accountData?: string;
  message: string;
}

export const ProductDetailPage: React.FC = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, settings, openAuthModal, refreshAuth, pushToast, setLoading } = useApp();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [items, setItems] = useState<AccountCardData[]>([]);
  const [error, setError] = useState('');

  // Image 2 Filter Bar states + server pagination
  const [priceFilter, setPriceFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Checkout / Blind-bag / Service states
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [targetInfo, setTargetInfo] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [buying, setBuying] = useState(false);
  const [insufficientShortfall, setInsufficientShortfall] = useState<number | null>(null);
  const [purchaseResult, setPurchaseResult] = useState<PurchaseResult | null>(null);
  const [copied, setCopied] = useState(false);

  async function loadProduct(opts?: {
    page?: number;
    priceFilter?: string;
    sort?: string;
    q?: string;
  }) {
    if (!slug) return;
    setLoading(true);
    setError('');
    const targetPage = opts?.page ?? page;
    const pf = opts?.priceFilter ?? priceFilter;
    const sort = opts?.sort ?? sortBy;
    const q = opts?.q ?? appliedSearch;

    const params = new URLSearchParams();
    params.set('page', String(targetPage));
    params.set('limit', '12');
    if (pf && pf !== 'all') params.set('priceFilter', pf);
    if (sort && sort !== 'default') params.set('sort', sort);
    if (q.trim()) params.set('q', q.trim());

    try {
      const res = await apiFetch<{
        product: ProductDetail;
        items: AccountCardData[];
        total?: number;
        page?: number;
        totalPages?: number;
      }>(`/api/store/products/${slug}?${params.toString()}`);
      setProduct(res.product);
      setItems(res.items);
      setTotalItems(res.total ?? res.items.length);
      setPage(res.page ?? targetPage);
      setTotalPages(res.totalPages ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được sản phẩm.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setPage(1);
    loadProduct({ page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const filteredItems = items;

  async function executePurchase() {
    if (!product) return;
    if (!user) {
      setConfirmOpen(false);
      openAuthModal('login');
      return;
    }
    setBuying(true);
    setInsufficientShortfall(null);
    try {
      const res = await fetch('/api/user/purchase', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': document.cookie.match(/csrf_token=([^;]+)/)?.[1] || '',
        },
        credentials: 'include',
        body: JSON.stringify({
          productId: product.id,
          targetInfo,
          quantity,
        }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = (await res.json()) as any;
      if (!res.ok) {
        if (data.insufficientBalance) {
          setInsufficientShortfall(data.shortfall);
          return;
        }
        throw new Error(data.error || 'Mua hàng thất bại.');
      }
      setPurchaseResult(data);
      setConfirmOpen(false);
      await refreshAuth();
      await loadProduct();
      pushToast('success', data.message);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Mua hàng thất bại.');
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

  if (!product) {
    return <div className="py-16 text-center text-sm text-slate-500 font-body">Đang tải danh sách tài khoản...</div>;
  }

  const isServiceOrItem = product.type === 'service' || product.type === 'item';
  const orderPrice = product.price * (product.type === 'item' ? quantity : 1);
  const currentBalance = user?.balance ?? 0;

  return (
    <div className="space-y-6 font-body">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/home"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-[var(--primary-color)]"
        >
          <ArrowLeft className="w-4 h-4" /> Quay lại Trang chủ
        </Link>
        <span className="px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[var(--primary-color)] dark:text-blue-300 text-xs font-bold">
          {product.group_name}
        </span>
      </div>

      {/* Category Summary Banner */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold font-nav uppercase text-slate-900 dark:text-white">
              {product.name}
            </h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1 ${
                product.can_change_password
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
              }`}
            >
              <KeyRound className="w-3 h-3" />
              {product.can_change_password ? 'Đổi được MK & SĐT' : 'Không đổi MK'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">{product.description}</p>
        </div>

        {product.type === 'blind_bag' && (
          <button
            type="button"
            disabled={product.available_stock <= 0}
            onClick={() => {
              if (!user) return openAuthModal('login');
              setInsufficientShortfall(null);
              setConfirmOpen(true);
            }}
            className="shrink-0 px-6 py-3 rounded-xl text-white font-bold text-xs sm:text-sm product-btn-view flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {product.available_stock > 0
              ? `MỞ TÚI MÙ NGẪU NHIÊN (${formatVnd(product.price)})`
              : 'TẠM HẾT HÀNG'}
          </button>
        )}
      </div>

      {/* Service / Item Order Form */}
      {isServiceOrItem ? (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 p-6 max-w-2xl mx-auto space-y-4">
          <div className="flex items-baseline gap-3">
            <span className="text-2xl font-extrabold text-red-600">{formatVnd(product.price)}</span>
            {product.original_price > product.price && (
              <span className="text-sm line-through text-slate-400">{formatVnd(product.original_price)}</span>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Thông tin tài khoản / UID nhận đơn</label>
            <input
              type="text"
              value={targetInfo}
              onChange={(e) => setTargetInfo(e.target.value)}
              placeholder="Ví dụ: UID 88192011 hoặc TK/MK + Ghi chú..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
            />
          </div>
          {product.type === 'item' && (
            <div>
              <label className="block text-xs font-bold mb-1">Số lượng</label>
              <input
                type="number"
                min={1}
                max={20}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                className="w-28 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (!user) return openAuthModal('login');
              if (!targetInfo.trim()) return pushToast('error', 'Vui lòng nhập thông tin tài khoản / UID.');
              setInsufficientShortfall(null);
              setConfirmOpen(true);
            }}
            className="w-full py-3 rounded-xl text-white font-bold text-sm product-btn-view cursor-pointer"
          >
            ĐẶT ĐƠN NGAY ({formatVnd(orderPrice)})
          </button>
        </div>
      ) : (
        <>
          {/* Image 2 Filter Bar */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-3">
                <label className="block text-[11px] font-bold uppercase text-emerald-600 mb-1">
                  🏷️ Mức Giá
                </label>
                <select
                  value={priceFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPriceFilter(val);
                    setPage(1);
                    loadProduct({ priceFilter: val, page: 1 });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
                >
                  <option value="all">Tất cả</option>
                  <option value="under_500k">Dưới 500.000 ₫</option>
                  <option value="500k_2m">500.000 ₫ - 2.000.000 ₫</option>
                  <option value="2m_5m">2.000.000 ₫ - 5.000.000 ₫</option>
                  <option value="over_5m">Trên 5.000.000 ₫</option>
                </select>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-bold uppercase text-blue-600 mb-1">
                  ⇅ Sắp Xếp
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSortBy(val);
                    setPage(1);
                    loadProduct({ sort: val, page: 1 });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
                >
                  <option value="default">Mặc định</option>
                  <option value="price_asc">Giá tăng dần</option>
                  <option value="price_desc">Giá giảm dần</option>
                  <option value="newest">Mới nhất</option>
                </select>
              </div>

              <div className="lg:col-span-4">
                <label className="block text-[11px] font-bold uppercase text-violet-600 mb-1">
                  🔍 Tìm Kiếm
                </label>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setAppliedSearch(searchInput);
                      setPage(1);
                      loadProduct({ q: searchInput, page: 1 });
                    }
                  }}
                  placeholder="Nhập mã SP, tên, ghi chú..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="lg:col-span-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAppliedSearch(searchInput);
                    setPage(1);
                    loadProduct({ q: searchInput, page: 1 });
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#0944f6] hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" /> Tìm
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPriceFilter('all');
                    setSortBy('default');
                    setSearchInput('');
                    setAppliedSearch('');
                    setPage(1);
                    loadProduct({ priceFilter: 'all', sort: 'default', q: '', page: 1 });
                  }}
                  className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Xóa
                </button>
              </div>
            </div>
          </div>

          {/* 4-Column Account Grid (Image 2) */}
          {filteredItems.length === 0 ? (
            <div className="bg-white dark:bg-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500 border border-slate-200 dark:border-slate-700">
              Không tìm thấy tài khoản phù hợp hoặc danh mục đã bán hết.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
                {filteredItems.map((acc, idx) => (
                  <AccountCard key={acc.id} item={acc} productSlug={product.slug} colorSeed={idx} />
                ))}
              </div>
              <Pagination
                page={page}
                totalPages={totalPages}
                totalItems={totalItems}
                onPageChange={(p) => {
                  loadProduct({ page: p });
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </div>
          )}
        </>
      )}

      {/* Confirmation Modal for Blind Bag / Service / Item */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4">
          <div className="swal2-popup w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold font-nav">XÁC NHẬN THANH TOÁN</h3>
                <p className="text-xs text-slate-500">Hệ thống kiểm tra số dư và giao tài khoản|mật khẩu tự động</p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Sản phẩm:</span>
                <strong>{product.name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Giá thanh toán:</span>
                <strong className="text-red-600">{formatVnd(orderPrice)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Số dư hiện tại:</span>
                <strong className={currentBalance >= orderPrice ? 'text-emerald-600' : 'text-red-600'}>
                  {formatVnd(currentBalance)}
                </strong>
              </div>
            </div>

            {currentBalance < orderPrice || insufficientShortfall !== null ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 text-xs text-amber-900 dark:text-amber-200">
                  Số dư không đủ (thiếu{' '}
                  <strong>{formatVnd(insufficientShortfall ?? orderPrice - currentBalance)}</strong>). Bạn có thể nạp thêm tiền hoặc liên hệ trả góp qua Zalo!
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href={settings.zalo_link || 'https://zalo.me/0855809219'}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 rounded-xl bg-[#0068ff] text-white font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" /> Liên hệ trả góp
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmOpen(false);
                      navigate('/nap-tien');
                    }}
                    className="py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Wallet className="w-4 h-4" /> Nạp thêm tiền
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="w-full py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            ) : (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 font-bold text-sm cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={buying}
                  onClick={executePurchase}
                  className="flex-1 py-2.5 rounded-xl text-white font-bold text-sm product-btn-view cursor-pointer disabled:opacity-60"
                >
                  {buying ? 'Đang xử lý...' : 'XÁC NHẬN MUA'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Instant Reveal Modal */}
      {purchaseResult && (
        <div className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4">
          <div className="swal2-popup w-full max-w-lg bg-white dark:bg-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 border border-emerald-400">
            <div className="text-center space-y-1">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-extrabold font-nav text-emerald-600">GIAO DỊCH THÀNH CÔNG!</h3>
              <p className="text-xs text-slate-500">
                Mã đơn: <strong>{purchaseResult.orderCode}</strong>
              </p>
            </div>

            {purchaseResult.accountData ? (
              <div className="p-4 rounded-xl bg-slate-900 text-emerald-300 font-mono text-xs sm:text-sm space-y-2">
                <div className="text-slate-400 text-[11px] uppercase">Thông tin tài khoản|mật khẩu:</div>
                <div className="break-all select-all text-amber-300 font-bold">{purchaseResult.accountData}</div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(purchaseResult.accountData || '');
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-sans font-bold cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Đã sao chép' : 'Sao chép thông tin'}
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-sm text-emerald-800 dark:text-emerald-200">
                {purchaseResult.message}
              </div>
            )}

            <div className="flex gap-2.5">
              <Link
                to="/lich-su-mua"
                className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-center font-bold text-sm"
              >
                Xem Lịch Sử Mua
              </Link>
              <button
                type="button"
                onClick={() => setPurchaseResult(null)}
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
