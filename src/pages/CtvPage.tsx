import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Database,
  ShoppingBag,
  LogOut,
  Menu,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  Briefcase,
  Pencil,
  Trash2,
  Upload,
  Zap,
  Loader2,
  KeyRound,
  BarChart3,
  X,
  Eye,
  CalendarClock,
} from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { runChunkedFastCheck } from '../lib/fastCheckClient';
import { useApp } from '../context/AppContext';
import { Pagination } from '../components/Pagination';
import { StockDetailModal, type StockDetailItem } from '../components/StockDetailModal';
import { InstallmentsPanel } from '../components/InstallmentsPanel';

type CtvTab = 'overview' | 'stock' | 'installments' | 'sales';

const CTV_TABS: Array<{ id: CtvTab; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Thống kê doanh số', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'stock', label: 'Kho tài khoản (LOG/REG)', icon: <Database className="w-4 h-4" /> },
  { id: 'installments', label: 'Quản lý góp acc', icon: <CalendarClock className="w-4 h-4" /> },
  { id: 'sales', label: 'Lịch sử đã bán', icon: <ShoppingBag className="w-4 h-4" /> },
];

export const CtvPage: React.FC = () => {
  const { user, authReady, pushToast, themeConfig, updateThemeConfig, logout } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<CtvTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Overview state
  const [overview, setOverview] = useState<{
    allowedProducts: Array<{ id: number; name: string; slug: string; account_type_default: string }>;
    summary: {
      availableCount: number;
      soldCount: number;
      totalSaleRevenue: number;
      totalPayout: number;
      currentMonthSaleRevenue: number;
      currentMonthPayout: number;
    };
    monthlyStats: Array<{
      monthKey: string;
      monthLabel: string;
      soldCount: number;
      saleRevenue: number;
      sellerPayout: number;
    }>;
  } | null>(null);

  // Stock state (CTV only allowed reg/log)
  const [stockItems, setStockItems] = useState<
    Array<{
      id: number;
      product_id: number;
      item_code: string;
      product_name?: string;
      account_type: 'reg' | 'log';
      price: number;
      seller_price: number;
      preview_image: string;
      note: string;
      status: string;
      check_status?: string;
      check_message?: string;
      checked_at?: string | null;
      data_plain: string;
      created_at: string;
    }>
  >([]);
  const [stockFilterType, setStockFilterType] = useState<string>('');
  const [stockStatusFilter, setStockStatusFilter] = useState<string>('');
  const [stockCheckFilter, setStockCheckFilter] = useState<string>('');
  const [stockSearch, setStockSearch] = useState<string>('');
  const [stockPage, setStockPage] = useState<number>(1);
  const [stockTotal, setStockTotal] = useState<number>(0);
  const [stockTotalPages, setStockTotalPages] = useState<number>(1);
  const [stockLoading, setStockLoading] = useState<boolean>(false);
  const stockSectionRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [viewingStock, setViewingStock] = useState<StockDetailItem | null>(null);
  const [checkingIds, setCheckingIds] = useState<Record<number, boolean>>({});
  const [batchChecking, setBatchChecking] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ checked: number; total: number; live: number } | null>(null);
  const stopBatchRef = useRef(false);
  const [selectedProdId, setSelectedProdId] = useState<number>(0);
  const [singleAcc, setSingleAcc] = useState({
    credentials: '',
    previewImage: '/art/demo-acc.jpg',
    accountType: 'log' as 'reg' | 'log',
    sellerPrice: 0,
    note: '',
  });
  const [bulkLines, setBulkLines] = useState('');
  const [submittingStock, setSubmittingStock] = useState(false);
  const [stockNotice, setStockNotice] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [pendingAccFile, setPendingAccFile] = useState<{ file: File; previewUrl: string } | null>(null);

  function resetCtvStockForm() {
    if (pendingAccFile) {
      URL.revokeObjectURL(pendingAccFile.previewUrl);
      setPendingAccFile(null);
    }
    setSingleAcc((prev) => ({
      ...prev,
      credentials: '',
      previewImage: '/art/demo-acc.jpg',
      sellerPrice: 0,
      note: '',
    }));
    setBulkLines('');
  }
  const [editingStock, setEditingStock] = useState<{
    id: number;
    credentials: string;
    previewImage: string;
    accountType: 'reg' | 'log';
    sellerPrice: number;
    note: string;
  } | null>(null);

  // Sales history state
  const [sales, setSales] = useState<
    Array<{
      id: number;
      order_code: string;
      item_code: string;
      product_name: string;
      account_type: string;
      data_plain: string;
      buyer_username: string;
      sale_price: number;
      seller_payout: number;
      shop_fee: number;
      created_at: string;
    }>
  >([]);

  // Change Password Modal
  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  async function uploadImageFile(file: File): Promise<string | null> {
    if (file.size > 5 * 1024 * 1024) {
      pushToast('error', 'Ảnh tối đa 5MB.');
      return null;
    }
    setUploadingImg(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ url: string; provider?: string }>('/api/ctv/upload', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      pushToast('success', 'Đã tải ảnh lên thành công!');
      return res.url;
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi tải ảnh.');
      return null;
    } finally {
      setUploadingImg(false);
    }
  }

  async function fetchCtvStock(opts?: {
    page?: number;
    status?: string;
    accountType?: string;
    checkStatus?: string;
    q?: string;
  }) {
    const page = opts?.page !== undefined ? opts.page : stockPage;
    const status = opts?.status !== undefined ? opts.status : stockStatusFilter;
    const accountType = opts?.accountType !== undefined ? opts.accountType : stockFilterType;
    const checkStatus = opts?.checkStatus !== undefined ? opts.checkStatus : stockCheckFilter;
    const q = opts?.q !== undefined ? opts.q : stockSearch;

    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', '30');
    if (status) params.set('status', status);
    if (accountType) params.set('accountType', accountType);
    if (checkStatus) params.set('checkStatus', checkStatus);
    if (q.trim()) params.set('q', q.trim());

    setStockLoading(true);
    try {
      const st = await apiFetch<{
        items: typeof stockItems;
        total: number;
        page: number;
        totalPages: number;
      }>(`/api/ctv/stock?${params.toString()}`);
      setStockItems(st.items);
      setStockTotal(st.total ?? st.items.length);
      setStockPage(st.page ?? page);
      setStockTotalPages(st.totalPages ?? 1);
    } finally {
      setStockLoading(false);
    }
  }

  async function loadTab(currentTab: CtvTab) {
    try {
      if (currentTab === 'overview') {
        const ov = await apiFetch<NonNullable<typeof overview>>('/api/ctv/overview');
        setOverview(ov);
        if (!selectedProdId && ov.allowedProducts[0]) {
          setSelectedProdId(ov.allowedProducts[0].id);
          setSingleAcc((prev) => ({
            ...prev,
            accountType: ov.allowedProducts[0].account_type_default === 'reg' ? 'reg' : 'log',
          }));
        }
      } else if (currentTab === 'stock') {
        const [ov] = await Promise.all([
          apiFetch<NonNullable<typeof overview>>('/api/ctv/overview'),
          fetchCtvStock({ page: stockPage }),
        ]);
        setOverview(ov);
        if (!selectedProdId && ov.allowedProducts[0]) {
          setSelectedProdId(ov.allowedProducts[0].id);
          setSingleAcc((prev) => ({
            ...prev,
            accountType: ov.allowedProducts[0].account_type_default === 'reg' ? 'reg' : 'log',
          }));
        }
      } else if (currentTab === 'sales') {
        const res = await apiFetch<{ sales: typeof sales }>('/api/ctv/sales');
        setSales(res.sales);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi tải dữ liệu cộng tác viên.');
    }
  }

  useEffect(() => {
    if (!user || user.role !== 'ctv') return;
    loadTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user]);

  // Require authenticated CTV role; otherwise redirect 100% to /home
  if (!authReady) {
    return null;
  }
  if (!user || user.role !== 'ctv') {
    return <Navigate to="/home" replace />;
  }

  const allowedProducts = overview?.allowedProducts || [];
  const displayedStock = stockItems;
  const previewDisplayPrice = Math.round((Number(singleAcc.sellerPrice) || 0) * 1.1);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex font-body">
      {/* Left Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-slate-900 text-slate-100 border-r border-slate-800 transition-all duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        } shrink-0 sticky top-0 h-screen`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5 text-white" />
            </span>
            {!sidebarCollapsed && (
              <div className="leading-tight">
                <div className="font-nav font-extrabold text-sm tracking-wide text-white">CTV PANEL</div>
                <div className="text-[10px] text-slate-400">Cộng tác viên bán acc</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {CTV_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              title={t.label}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="shrink-0">{t.icon}</span>
              {!sidebarCollapsed && <span className="truncate">{t.label}</span>}
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1.5">
          <button
            type="button"
            onClick={() => setPwOpen(true)}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 transition cursor-pointer"
          >
            <KeyRound className="w-4 h-4 shrink-0 text-amber-400" />
            {!sidebarCollapsed && <span>Đổi mật khẩu</span>}
          </button>
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/home', { replace: true });
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-400 hover:bg-rose-950/50 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Đăng xuất CTV</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 lg:hidden flex"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-64 bg-slate-900 text-slate-100 h-full p-4 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <span className="font-nav font-extrabold text-sm">CTV PANEL</span>
              <button type="button" onClick={() => setMobileOpen(false)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 space-y-1">
              {CTV_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer ${
                    tab === t.id ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </nav>
            <div className="space-y-1.5 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setPwOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-amber-300 hover:bg-slate-800 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" /> Đổi mật khẩu
              </button>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/home', { replace: true });
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-400 hover:bg-rose-950/50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> Đăng xuất
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Right Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold font-nav uppercase text-slate-900 dark:text-white">
                {CTV_TABS.find((x) => x.id === tab)?.label}
              </h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Cộng tác viên chỉ đăng acc LOG / REG • Giá hiển thị trên web tự động cộng +10%
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPwOpen(true)}
              className="px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Đổi mật khẩu</span>
            </button>
            <button
              type="button"
              onClick={() =>
                updateThemeConfig({ theme: themeConfig.theme === 'dark' ? 'light' : 'dark' })
              }
              className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
              title="Đổi giao diện Sáng / Tối"
            >
              {themeConfig.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>
            <div className="px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              CTV: {user.username}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-6">
          <div key={tab} className="page-enter space-y-6">
          {/* 1. OVERVIEW */}
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Thực nhận tháng này', val: formatVnd(overview.summary.currentMonthPayout), color: 'text-emerald-600' },
                  { label: 'Doanh số web tháng này', val: formatVnd(overview.summary.currentMonthSaleRevenue), color: 'text-blue-600' },
                  { label: 'Tổng thực nhận (tất cả)', val: formatVnd(overview.summary.totalPayout), color: 'text-teal-600' },
                  { label: 'Tổng doanh số web', val: formatVnd(overview.summary.totalSaleRevenue), color: 'text-indigo-600' },
                  { label: 'Acc đã bán', val: overview.summary.soldCount, color: 'text-violet-600' },
                  { label: 'Acc đang bán trong kho', val: overview.summary.availableCount, color: 'text-amber-600' },
                ].map((stat, i) => (
                  <div
                    key={i}
                    className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm"
                  >
                    <div className="text-xs text-slate-500">{stat.label}</div>
                    <div className={`text-lg sm:text-xl font-extrabold mt-1 ${stat.color}`}>{stat.val}</div>
                  </div>
                ))}
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-nav font-bold flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-emerald-600" />
                    THỐNG KÊ DOANH SỐ ĐÃ BÁN THEO THÁNG
                  </h3>
                  <span className="text-xs text-slate-400">
                    Doanh số bán trên web đã bao gồm +10% phí sàn; Thực nhận là giá gốc bạn nhập
                  </span>
                </div>

                {(() => {
                  const chartMonths = [...overview.monthlyStats].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
                  const maxVal = Math.max(1, ...chartMonths.map((x) => Math.max(x.saleRevenue, x.sellerPayout)));
                  return (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          Biểu đồ so sánh theo tháng
                        </span>
                        <div className="flex items-center gap-4">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-blue-600">
                            <span className="w-3 h-3 rounded-sm bg-blue-600 inline-block" /> Doanh số bán (Web +10%)
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
                            <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" /> Thực nhận CTV
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-44 pt-4">
                        {chartMonths.map((m) => {
                          const saleH = m.saleRevenue > 0 ? Math.max(8, Math.round((m.saleRevenue / maxVal) * 100)) : 2;
                          const payH = m.sellerPayout > 0 ? Math.max(8, Math.round((m.sellerPayout / maxVal) * 100)) : 2;
                          return (
                            <div key={m.monthKey} className="flex flex-col items-center h-full justify-end gap-1.5">
                              <div className="w-full flex items-end justify-center gap-1 sm:gap-1.5 h-32">
                                <div
                                  className="w-3.5 sm:w-5 rounded-t-md bg-gradient-to-t from-blue-600 to-sky-400 transition-all"
                                  style={{ height: `${saleH}%` }}
                                  title={`Tháng ${m.monthLabel} — Doanh số bán: ${formatVnd(m.saleRevenue)}`}
                                />
                                <div
                                  className="w-3.5 sm:w-5 rounded-t-md bg-gradient-to-t from-emerald-600 to-teal-400 transition-all"
                                  style={{ height: `${payH}%` }}
                                  title={`Tháng ${m.monthLabel} — Thực nhận: ${formatVnd(m.sellerPayout)}`}
                                />
                              </div>
                              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                {m.monthLabel}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                <div
                  className={`overflow-x-auto transition-opacity duration-150 ${
                    stockLoading ? 'opacity-55 pointer-events-none' : 'opacity-100'
                  }`}
                >
                  <table className="w-full text-xs sm:text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Tháng</th>
                        <th className="px-4 py-2.5">Số acc đã bán</th>
                        <th className="px-4 py-2.5">Doanh số bán trên web (+10%)</th>
                        <th className="px-4 py-2.5">Số tiền thực nhận</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overview.monthlyStats.map((m) => (
                        <tr key={m.monthKey}>
                          <td className="px-4 py-2.5 font-bold">{m.monthLabel}</td>
                          <td className="px-4 py-2.5">{m.soldCount} acc</td>
                          <td className="px-4 py-2.5 font-bold text-blue-600">{formatVnd(m.saleRevenue)}</td>
                          <td className="px-4 py-2.5 font-bold text-emerald-600">{formatVnd(m.sellerPayout)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 2. STOCK */}
          {tab === 'stock' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 font-medium">
                Quy tắc Cộng tác viên: Chỉ được đăng tài khoản loại <b>LOG</b> hoặc <b>REG</b> (hệ thống chặn đăng Túi mù và dịch vụ khác). Khi nhập giá gốc, giá hiển thị bán trên web sẽ <b>tự động cộng thêm 10%</b>.
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Single Add */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-nav font-bold text-sm uppercase text-emerald-600">
                    + ĐĂNG 1 TÀI KHOẢN MỚI
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="col-span-2">
                      <label className="block font-bold mb-1">Danh mục (chỉ LOG / REG)</label>
                      <select
                        value={selectedProdId || allowedProducts[0]?.id || ''}
                        onChange={(e) => {
                          const pid = Number(e.target.value);
                          setSelectedProdId(pid);
                          const matched = allowedProducts.find((p) => p.id === pid);
                          if (matched) {
                            setSingleAcc((prev) => ({
                              ...prev,
                              accountType: matched.account_type_default === 'reg' ? 'reg' : 'log',
                            }));
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        {allowedProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.account_type_default.toUpperCase()})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-2">
                      <label className="block font-bold mb-1">Tài khoản|Mật khẩu</label>
                      <input
                        type="text"
                        value={singleAcc.credentials}
                        onChange={(e) => setSingleAcc({ ...singleAcc, credentials: e.target.value })}
                        placeholder="taikhoan|matkhau"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-bold mb-1">Loại tài khoản</label>
                      <select
                        value={singleAcc.accountType}
                        onChange={(e) =>
                          setSingleAcc({ ...singleAcc, accountType: e.target.value as 'reg' | 'log' })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="log">log</option>
                        <option value="reg">reg</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold mb-1">Giá gốc nhận về (VNĐ)</label>
                      <input
                        type="number"
                        min={1000}
                        placeholder="Nhập giá gốc (VNĐ)..."
                        value={singleAcc.sellerPrice || ''}
                        onChange={(e) => setSingleAcc({ ...singleAcc, sellerPrice: Number(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      />
                      <div className="mt-1 text-[11px] font-bold text-blue-600">
                        Giá hiển thị trên web (+10%): {formatVnd(previewDisplayPrice)}
                      </div>
                    </div>

                    <div className="col-span-2 space-y-2">
                      <label className="block font-bold mb-1">Ảnh</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={pendingAccFile ? pendingAccFile.file.name : singleAcc.previewImage}
                          readOnly={Boolean(pendingAccFile)}
                          onChange={(e) => setSingleAcc({ ...singleAcc, previewImage: e.target.value })}
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        />
                        <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
                          <Upload className="w-3.5 h-3.5" /> Chọn ảnh
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            disabled={uploadingImg}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              if (pendingAccFile) URL.revokeObjectURL(pendingAccFile.previewUrl);
                              const previewUrl = URL.createObjectURL(file);
                              setPendingAccFile({ file, previewUrl });
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                      {(pendingAccFile?.previewUrl || singleAcc.previewImage) && (
                        <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center gap-3">
                          <img
                            src={pendingAccFile?.previewUrl || singleAcc.previewImage}
                            alt="Xem trước"
                            className="w-32 h-20 object-cover rounded-lg border border-slate-300 dark:border-slate-600 shrink-0 bg-slate-950"
                          />
                          <div className="min-w-0 flex-1 text-xs font-medium text-slate-700 dark:text-slate-200 break-all line-clamp-2">
                            {pendingAccFile ? pendingAccFile.file.name : singleAcc.previewImage}
                          </div>
                          {pendingAccFile && (
                            <button
                              type="button"
                              onClick={() => {
                                URL.revokeObjectURL(pendingAccFile.previewUrl);
                                setPendingAccFile(null);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Xóa ảnh
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="col-span-2">
                      <label className="block font-bold mb-1">Ghi chú (ngăn cách thẻ bằng |)</label>
                      <textarea
                        rows={2}
                        value={singleAcc.note}
                        onChange={(e) => setSingleAcc({ ...singleAcc, note: e.target.value })}
                        placeholder="Để trống để dùng ghi chú mặc định (Hỗ trợ góp 50%...)"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                  {stockNotice && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-between gap-2">
                      <span>{stockNotice}</span>
                      <button
                        type="button"
                        onClick={() => setStockNotice('')}
                        className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={uploadingImg || submittingStock || allowedProducts.length === 0}
                    onClick={async () => {
                      const pid = selectedProdId || allowedProducts[0]?.id;
                      if (!pid) return;
                      setSubmittingStock(true);
                      try {
                        let finalImg = singleAcc.previewImage;
                        if (pendingAccFile) {
                          const uploadedUrl = await uploadImageFile(pendingAccFile.file);
                          if (!uploadedUrl) return;
                          finalImg = uploadedUrl;
                        }
                        const res = await apiFetch<{ itemCode: string; displayPrice: number }>('/api/ctv/stock/create', {
                          method: 'POST',
                          body: JSON.stringify({ productId: pid, ...singleAcc, previewImage: finalImg }),
                        });
                        const msg = `Đã tải acc #${res.itemCode} lên kho thành công! Giá web (+10%): ${formatVnd(res.displayPrice)}`;
                        resetCtvStockForm();
                        setStockNotice(msg);
                        pushToast('success', msg);
                        await loadTab('stock');
                      } catch (err) {
                        pushToast('error', err instanceof Error ? err.message : 'Lỗi thêm tài khoản vào kho.');
                      } finally {
                        setSubmittingStock(false);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                  >
                    {uploadingImg ? 'ĐANG TẢI ẢNH...' : submittingStock ? 'ĐANG LƯU...' : '+ ĐĂNG TÀI KHOẢN VÀO KHO'}
                  </button>
                </div>

                {/* Bulk Add */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between">
                  <div className="space-y-3">
                    <h3 className="font-nav font-bold text-sm uppercase">NHẬP KHO HÀNG LOẠT (LOG / REG)</h3>
                    <p className="text-xs text-slate-500">
                      Mỗi dòng 1 cặp <code>tài khoản|mật khẩu</code>, dùng ảnh, danh mục, loại ({singleAcc.accountType.toUpperCase()}) và giá web <b>{formatVnd(previewDisplayPrice)}</b> (+10%).
                    </p>
                    <textarea
                      rows={8}
                      value={bulkLines}
                      onChange={(e) => setBulkLines(e.target.value)}
                      placeholder={'acc_ctv_01|Pass@123\nacc_ctv_02|Pass@456'}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={uploadingImg || submittingStock || allowedProducts.length === 0}
                    onClick={async () => {
                      const pid = selectedProdId || allowedProducts[0]?.id;
                      if (!pid) return;
                      setSubmittingStock(true);
                      try {
                        let finalImg = singleAcc.previewImage;
                        if (pendingAccFile) {
                          const uploadedUrl = await uploadImageFile(pendingAccFile.file);
                          if (!uploadedUrl) return;
                          finalImg = uploadedUrl;
                        }
                        const res = await apiFetch<{ count: number; displayPrice: number }>('/api/ctv/stock/bulk', {
                          method: 'POST',
                          body: JSON.stringify({
                            productId: pid,
                            lines: bulkLines,
                            accountType: singleAcc.accountType,
                            sellerPrice: singleAcc.sellerPrice,
                            previewImage: finalImg,
                            note: singleAcc.note,
                          }),
                        });
                        const msg = `Đã tải lên thành công ${res.count} acc (giá web: ${formatVnd(res.displayPrice)}/acc)!`;
                        resetCtvStockForm();
                        setStockNotice(msg);
                        pushToast('success', msg);
                        await loadTab('stock');
                      } catch (err) {
                        pushToast('error', err instanceof Error ? err.message : 'Lỗi nhập kho hàng loạt.');
                      } finally {
                        setSubmittingStock(false);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                  >
                    {uploadingImg ? 'ĐANG TẢI ẢNH...' : submittingStock ? 'ĐANG NHẬP KHO...' : 'NHẬP HÀNG LOẠT VÀO KHO CỦA TÔI'}
                  </button>
                </div>
              </div>

              {/* Filter & Stock Table */}
              <div
                ref={stockSectionRef}
                className="scroll-mt-4 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">Lọc loại:</span>
                    {[
                      { id: '', label: 'Tất cả' },
                      { id: 'log', label: 'LOG' },
                      { id: 'reg', label: 'REG' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setStockFilterType(opt.id);
                          setStockPage(1);
                          fetchCtvStock({ accountType: opt.id, page: 1 });
                        }}
                        className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                          stockFilterType === opt.id
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <select
                      value={stockStatusFilter}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStockStatusFilter(val);
                        setStockPage(1);
                        fetchCtvStock({ status: val, page: 1 });
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                    >
                      <option value="">Tất cả trạng thái</option>
                      <option value="available">Còn hàng</option>
                      <option value="sold">Đã bán</option>
                    </select>
                    <select
                      value={stockCheckFilter}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStockCheckFilter(val);
                        setStockPage(1);
                        fetchCtvStock({ checkStatus: val, page: 1 });
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                    >
                      <option value="">Tất cả TT check</option>
                      <option value="UNCHECKED">Chưa check</option>
                      <option value="LIVE">LIVE</option>
                      <option value="INVALID_AUTH">SAI PASS / DIE</option>
                      <option value="BANNED">BỊ BAN</option>
                      <option value="NO_PLAYER">CHƯA TẠO NV</option>
                      <option value="RATE_LIMITED">CHẶN 105/159</option>
                      <option value="ERROR">LỖI CHECK</option>
                    </select>
                    <input
                      type="text"
                      value={stockSearch}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStockSearch(val);
                        if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                        searchDebounceRef.current = setTimeout(() => {
                          setStockPage(1);
                          fetchCtvStock({ q: val, page: 1 });
                        }, 350);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                          setStockPage(1);
                          fetchCtvStock({ q: stockSearch, page: 1 });
                        }
                      }}
                      placeholder="Tìm mã #, tài khoản, ghi chú..."
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 w-48"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                        setStockPage(1);
                        fetchCtvStock({ q: stockSearch, page: 1 });
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      {stockLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Tìm
                    </button>
                    {(stockFilterType || stockStatusFilter || stockCheckFilter || stockSearch) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                          setStockFilterType('');
                          setStockStatusFilter('');
                          setStockCheckFilter('');
                          setStockSearch('');
                          setStockPage(1);
                          fetchCtvStock({ accountType: '', status: '', checkStatus: '', q: '', page: 1 });
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Xóa lọc
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={batchChecking || stockTotal === 0}
                      onClick={async () => {
                        stopBatchRef.current = false;
                        setBatchChecking(true);
                        setBatchProgress(null);
                        try {
                          const params = new URLSearchParams();
                          if (stockFilterType) params.set('accountType', stockFilterType);
                          if (stockCheckFilter) params.set('checkStatus', stockCheckFilter);
                          if (stockSearch.trim()) params.set('q', stockSearch.trim());
                          const summary = await runChunkedFastCheck({
                            idsEndpoint: `/api/ctv/stock/available-ids?${params.toString()}`,
                            batchEndpoint: '/api/ctv/stock/check-batch',
                            delayMs: 2000,
                            chunkSize: 10,
                            shouldStop: () => stopBatchRef.current,
                            onProgress: ({ checkedCount, totalTarget, liveCount, chunkResults }) => {
                              setBatchProgress({ checked: checkedCount, total: totalTarget, live: liveCount });
                              if (chunkResults.length > 0) {
                                const nowIso = new Date().toISOString();
                                const map = new Map(chunkResults.map((r) => [r.id, r]));
                                setStockItems((prev) =>
                                  prev.map((row) => {
                                    const hit = map.get(row.id);
                                    return hit
                                      ? {
                                          ...row,
                                          check_status: hit.check_status,
                                          check_message: hit.check_message,
                                          checked_at: nowIso,
                                        }
                                      : row;
                                  })
                                );
                              }
                            },
                          });

                          if (summary.totalTarget === 0) {
                            pushToast('info', 'Không có tài khoản khả dụng nào để check.');
                          } else if (summary.stoppedEarly) {
                            pushToast(
                              'info',
                              `Đã dừng sớm (${summary.checkedCount}/${summary.totalTarget} acc, LIVE: ${summary.liveCount}): ${summary.stopReason}`
                            );
                          } else if (summary.cancelled) {
                            pushToast(
                              'info',
                              `Đã dừng thủ công tại ${summary.checkedCount}/${summary.totalTarget} acc (LIVE: ${summary.liveCount}).`
                            );
                          } else {
                            pushToast(
                              'success',
                              `Check nhanh hoàn tất ${summary.checkedCount}/${summary.totalTarget} acc (LIVE: ${summary.liveCount})`
                            );
                          }
                          await fetchCtvStock();
                        } catch (err) {
                          pushToast('error', err instanceof Error ? err.message : 'Lỗi khi check hàng loạt.');
                        } finally {
                          setBatchChecking(false);
                          setBatchProgress(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      title="Check nhanh toàn bộ acc khả dụng qua Gateway 1001/1003 (delay 2 giây/acc)"
                    >
                      {batchChecking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                      {batchChecking
                        ? batchProgress
                          ? `Đang check ${batchProgress.checked}/${batchProgress.total} (LIVE: ${batchProgress.live})...`
                          : 'Đang lấy danh sách acc...'
                        : 'Check nhanh toàn bộ (delay 2s)'}
                    </button>
                    {batchChecking && (
                      <button
                        type="button"
                        onClick={() => {
                          stopBatchRef.current = true;
                          pushToast('info', 'Đang dừng sau lượt acc hiện tại...');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Dừng check
                      </button>
                    )}
                    <span className="text-slate-400">Tổng: {stockTotal} tài khoản của bạn</span>
                  </div>
                </div>

                <div
                  className={`overflow-x-auto transition-opacity duration-150 ${
                    stockLoading ? 'opacity-55 pointer-events-none' : 'opacity-100'
                  }`}
                >
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5 whitespace-nowrap">Ảnh / Mã</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Tài khoản|Mật khẩu</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Loại</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Thực nhận (Gốc)</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Giá bán web (+10%)</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Check nhanh (1001/1003)</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Trạng thái</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedStock.map((s) => {
                        const isChecking = Boolean(checkingIds[s.id]);
                        const cs = s.check_status || '';
                        const checkBadgeCls =
                          cs === 'LIVE'
                            ? 'bg-emerald-100 text-emerald-700'
                            : cs === 'INVALID_AUTH' || cs === 'BANNED'
                            ? 'bg-rose-100 text-rose-700'
                            : cs === 'NO_PLAYER' || cs === 'RATE_LIMITED'
                            ? 'bg-amber-100 text-amber-800'
                            : cs === 'ERROR'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
                        const checkLabel =
                          cs === 'LIVE'
                            ? 'LIVE'
                            : cs === 'INVALID_AUTH'
                            ? 'SAI PASS / DIE'
                            : cs === 'BANNED'
                            ? 'BỊ BAN'
                            : cs === 'NO_PLAYER'
                            ? 'CHƯA TẠO NV'
                            : cs === 'RATE_LIMITED'
                            ? 'CHẶN 105/159'
                            : cs === 'ERROR'
                            ? 'LỖI CHECK'
                            : 'Chưa check';
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                            <td className="px-3 py-2.5 align-middle min-w-[200px] max-w-[230px]">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={s.preview_image || '/art/demo-acc.jpg'}
                                  alt={s.item_code}
                                  onClick={() => setViewingStock(s)}
                                  title="Bấm để xem chi tiết"
                                  className="w-12 h-8 shrink-0 rounded object-cover border border-slate-300 dark:border-slate-700 cursor-pointer"
                                />
                                <button
                                  type="button"
                                  onClick={() => setViewingStock(s)}
                                  title="Bấm để xem đầy đủ thông tin"
                                  className="min-w-0 flex-1 text-left group cursor-pointer"
                                >
                                  <div className="font-bold text-slate-900 dark:text-white truncate group-hover:text-blue-600">
                                    #{s.item_code}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate">{s.product_name || '—'}</div>
                                </button>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 align-middle max-w-[175px]">
                              <button
                                type="button"
                                onClick={() => setViewingStock(s)}
                                title="Bấm để xem đầy đủ tài khoản|mật khẩu"
                                className="block w-full text-left font-mono text-emerald-700 dark:text-emerald-300 truncate hover:underline cursor-pointer"
                              >
                                {s.data_plain}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 align-middle uppercase font-bold whitespace-nowrap">{s.account_type}</td>
                            <td className="px-3 py-2.5 align-middle font-bold text-emerald-600 whitespace-nowrap">{formatVnd(s.seller_price || Math.round(s.price / 1.1))}</td>
                            <td className="px-3 py-2.5 align-middle font-bold text-blue-600 whitespace-nowrap">{formatVnd(s.price)}</td>
                            <td className="px-3 py-2.5 align-middle max-w-[200px]">
                              <span className={`inline-block px-2 py-0.5 rounded-full font-bold text-[10px] whitespace-nowrap ${checkBadgeCls}`}>
                                {checkLabel}
                              </span>
                              {s.check_message && (
                                <button
                                  type="button"
                                  onClick={() => setViewingStock(s)}
                                  title="Bấm để xem đầy đủ thông báo check"
                                  className="block w-full text-left text-[10px] text-slate-500 truncate mt-0.5 hover:text-blue-600 cursor-pointer"
                                >
                                  {s.check_message}
                                </button>
                              )}
                            </td>
                            <td className="px-3 py-2.5 align-middle whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full font-bold ${
                                  s.status === 'available'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {s.status === 'available' ? 'Còn hàng' : 'Đã bán'}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 align-middle whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setViewingStock(s)}
                                  className="text-slate-500 hover:text-blue-600 cursor-pointer"
                                  title="Xem đầy đủ"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                {s.status === 'available' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isChecking || batchChecking}
                                      onClick={async () => {
                                        setCheckingIds((prev) => ({ ...prev, [s.id]: true }));
                                        try {
                                          const res = await apiFetch<{
                                            check_status: string;
                                            check_message: string;
                                            checked_at: string;
                                          }>(`/api/ctv/stock/${s.id}/check`, { method: 'POST' });
                                          setStockItems((prev) =>
                                            prev.map((row) =>
                                              row.id === s.id
                                                ? {
                                                    ...row,
                                                    check_status: res.check_status,
                                                    check_message: res.check_message,
                                                    checked_at: res.checked_at,
                                                  }
                                                : row
                                            )
                                          );
                                          pushToast(
                                            res.check_status === 'LIVE'
                                              ? 'success'
                                              : res.check_status === 'INVALID_AUTH' || res.check_status === 'BANNED'
                                              ? 'error'
                                              : 'info',
                                            `#${s.item_code}: ${res.check_message}`
                                          );
                                        } finally {
                                          setCheckingIds((prev) => {
                                            const next = { ...prev };
                                            delete next[s.id];
                                            return next;
                                          });
                                        }
                                      }}
                                      className="text-amber-600 hover:text-amber-700 cursor-pointer disabled:opacity-50"
                                      title="Check nhanh (1001/1003)"
                                    >
                                      {isChecking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingStock({
                                          id: s.id,
                                          credentials: s.data_plain,
                                          previewImage: s.preview_image,
                                          accountType: s.account_type === 'reg' ? 'reg' : 'log',
                                          sellerPrice: s.seller_price || Math.round(s.price / 1.1),
                                          note: s.note,
                                        })
                                      }
                                      className="text-blue-600 cursor-pointer"
                                      title="Sửa"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await apiFetch(`/api/ctv/stock/${s.id}`, { method: 'DELETE' });
                                        pushToast('info', 'Đã xóa acc khỏi kho');
                                        loadTab('stock');
                                      }}
                                      className="text-red-500 cursor-pointer"
                                      title="Xóa"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {displayedStock.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                            Bạn chưa đăng tài khoản nào.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  page={stockPage}
                  totalPages={stockTotalPages}
                  totalItems={stockTotal}
                  onPageChange={(p) => {
                    fetchCtvStock({ page: p });
                    stockSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              </div>
            </div>
          )}

          {/* 3. SALES HISTORY */}
          {tab === 'sales' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-nav font-bold text-sm">LỊCH SỬ ACC ĐÃ BÁN ({sales.length})</h3>
              </div>
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mã đơn / Acc</th>
                    <th className="px-4 py-3">Sản phẩm</th>
                    <th className="px-4 py-3">Tài khoản game</th>
                    <th className="px-4 py-3">Người mua acc</th>
                    <th className="px-4 py-3">Giá bán web</th>
                    <th className="px-4 py-3">Phí shop (10%)</th>
                    <th className="px-4 py-3">Thực nhận</th>
                    <th className="px-4 py-3">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sales.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-bold">
                        {s.order_code}
                        <div className="text-[11px] font-normal text-slate-400">#{s.item_code}</div>
                      </td>
                      <td className="px-4 py-3">
                        {s.product_name}
                        <div className="text-[11px] uppercase font-bold text-slate-400">{s.account_type}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {s.data_plain || '—'}
                      </td>
                      <td className="px-4 py-3 font-bold text-violet-600">{s.buyer_username}</td>
                      <td className="px-4 py-3 font-bold text-blue-600">{formatVnd(s.sale_price)}</td>
                      <td className="px-4 py-3 text-slate-500">{formatVnd(s.shop_fee)}</td>
                      <td className="px-4 py-3 font-extrabold text-emerald-600">{formatVnd(s.seller_payout)}</td>
                      <td className="px-4 py-3 text-xs text-slate-400">
                        {new Date(s.created_at).toLocaleString('vi-VN')}
                      </td>
                    </tr>
                  ))}
                  {sales.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        Chưa có tài khoản nào được bán.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 4. INSTALLMENTS */}
          {tab === 'installments' && <InstallmentsPanel role="ctv" pushToast={pushToast} />}
          </div>
        </main>
      </div>

      <StockDetailModal
        item={viewingStock}
        showCtvOriginalPrice
        onClose={() => setViewingStock(null)}
        onEdit={
          viewingStock
            ? () =>
                setEditingStock({
                  id: viewingStock.id,
                  credentials: viewingStock.data_plain,
                  previewImage: viewingStock.preview_image,
                  accountType: viewingStock.account_type === 'reg' ? 'reg' : 'log',
                  sellerPrice: viewingStock.seller_price || Math.round(viewingStock.price / 1.1),
                  note: viewingStock.note,
                })
            : undefined
        }
      />

      {/* Edit Stock Modal */}
      {editingStock && (
        <div className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
            <h3 className="font-nav font-bold text-base">CHỈNH SỬA TÀI KHOẢN #{editingStock.id}</h3>
            <input
              type="text"
              value={editingStock.credentials}
              onChange={(e) => setEditingStock({ ...editingStock, credentials: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={editingStock.accountType}
                onChange={(e) =>
                  setEditingStock({ ...editingStock, accountType: e.target.value as 'reg' | 'log' })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="log">log</option>
                <option value="reg">reg</option>
              </select>
              <div>
                <input
                  type="number"
                  value={editingStock.sellerPrice}
                  onChange={(e) => setEditingStock({ ...editingStock, sellerPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <div className="text-[11px] font-bold text-blue-600 mt-1">
                  Web (+10%): {formatVnd(Math.round((editingStock.sellerPrice || 0) * 1.1))}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={editingStock.previewImage}
                onChange={(e) => setEditingStock({ ...editingStock, previewImage: e.target.value })}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <label className="px-3 py-2 rounded-xl bg-slate-800 text-white font-bold flex items-center gap-1 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Ảnh
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const url = await uploadImageFile(file);
                    if (url) setEditingStock({ ...editingStock, previewImage: url });
                  }}
                />
              </label>
            </div>
            <textarea
              rows={2}
              value={editingStock.note}
              onChange={(e) => setEditingStock({ ...editingStock, note: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStock(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/ctv/stock/${editingStock.id}`, {
                    method: 'PUT',
                    body: JSON.stringify(editingStock),
                  });
                  setEditingStock(null);
                  pushToast('success', 'Đã cập nhật tài khoản!');
                  loadTab('stock');
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
              >
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {pwOpen && (
        <div className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (newPw.length < 6) return pushToast('error', 'Mật khẩu mới tối thiểu 6 ký tự.');
              if (newPw !== confirmPw) return pushToast('error', 'Xác nhận mật khẩu chưa khớp.');
              setPwSaving(true);
              try {
                await apiFetch('/api/auth/change-password', {
                  method: 'POST',
                  body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
                });
                pushToast('success', 'Đổi mật khẩu thành công!');
                setCurPw('');
                setNewPw('');
                setConfirmPw('');
                setPwOpen(false);
              } finally {
                setPwSaving(false);
              }
            }}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-3.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-nav font-bold text-base flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-500" /> ĐỔI MẬT KHẨU CỘNG TÁC VIÊN
              </h3>
              <button type="button" onClick={() => setPwOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-bold mb-1">Mật khẩu hiện tại</label>
              <input
                type="password"
                required
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Mật khẩu mới</label>
              <input
                type="password"
                required
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Nhập lại mật khẩu mới</label>
              <input
                type="password"
                required
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPwOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 font-bold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={pwSaving}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60"
              >
                {pwSaving ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
