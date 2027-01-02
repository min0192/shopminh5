import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  Database,
  Wallet,
  Users,
  ShoppingBag,
  Newspaper,
  Settings as SettingsIcon,
  Award,
  ScrollText,
  Plus,
  Trash2,
  Check,
  X,
  Lock,
  Unlock,
  Search,
  LogOut,
  Menu,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Pencil,
  Upload,
  BarChart3,
  Image as ImageIcon,
  Zap,
  Loader2,
  KeyRound,
  Briefcase,
  Eye,
  CalendarClock,
} from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { runChunkedFastCheck } from '../lib/fastCheckClient';
import { useApp } from '../context/AppContext';
import { Pagination } from '../components/Pagination';
import { StockDetailModal, type StockDetailItem } from '../components/StockDetailModal';
import { InstallmentsPanel } from '../components/InstallmentsPanel';

type AdminTab =
  | 'overview'
  | 'catalog'
  | 'stock'
  | 'installments'
  | 'deposits'
  | 'users'
  | 'ctv_manage'
  | 'orders'
  | 'news'
  | 'settings'
  | 'affiliate'
  | 'logs';

const TABS: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Tổng quan', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'catalog', label: 'Nhóm & Sản phẩm', icon: <FolderKanban className="w-4 h-4" /> },
  { id: 'stock', label: 'Kho tài khoản', icon: <Database className="w-4 h-4" /> },
  { id: 'installments', label: 'Quản lý góp acc', icon: <CalendarClock className="w-4 h-4" /> },
  { id: 'deposits', label: 'Tổng lịch sử nạp', icon: <Wallet className="w-4 h-4" /> },
  { id: 'users', label: 'Người dùng', icon: <Users className="w-4 h-4" /> },
  { id: 'ctv_manage', label: 'Quản lý CTV', icon: <Briefcase className="w-4 h-4" /> },
  { id: 'orders', label: 'Đơn hàng', icon: <ShoppingBag className="w-4 h-4" /> },
  { id: 'news', label: 'Tin tức', icon: <Newspaper className="w-4 h-4" /> },
  { id: 'settings', label: 'Cài đặt Shop', icon: <SettingsIcon className="w-4 h-4" /> },
  { id: 'affiliate', label: 'TTLK & Rút thưởng', icon: <Award className="w-4 h-4" /> },
  { id: 'logs', label: 'Nhật ký Admin', icon: <ScrollText className="w-4 h-4" /> },
];

export const AdminPage: React.FC = () => {
  const { user, authReady, pushToast, refreshSettings, themeConfig, updateThemeConfig, logout } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Overview state
  const [overview, setOverview] = useState<{
    totalRevenue: number;
    totalApprovedDeposits?: number;
    currentMonthRevenue?: number;
    currentMonthDeposits?: number;
    currentMonthVisits?: number;
    currentMonthUniqueVisitors?: number;
    totalVisits?: number;
    monthlyStats?: Array<{
      monthKey: string;
      monthLabel: string;
      orderRevenue: number;
      orderCount: number;
      depositTotal: number;
      depositCount: number;
      visits?: number;
      uniqueVisitors?: number;
    }>;
    totalOrders: number;
    totalUsers: number;
    pendingDeposits: number;
    availableStock: number;
    recentLogs: Array<{ id: number; admin_username: string; action: string; target: string; detail: string; created_at: string }>;
  } | null>(null);

  // Catalog state
  const [groups, setGroups] = useState<Array<{ id: number; name: string; has_search: number; sort: number }>>([]);
  const [products, setProducts] = useState<
    Array<{
      id: number;
      group_id: number;
      group_name: string;
      name: string;
      slug: string;
      price: number;
      original_price: number;
      image: string;
      type: string;
      account_type_default: string;
      category_tag: string;
      badge_text: string;
      can_change_password: number;
      description: string;
      available_stock: number;
      sold_stock: number;
      sort: number;
    }>
  >([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupSort, setNewGroupSort] = useState(5);
  const [newProd, setNewProd] = useState({
    group_id: 1,
    name: '',
    price: 50000,
    type: 'account_select',
    account_type_default: 'log',
    category_tag: 'type1',
    image: '/art/demo-acc.jpg',
    badge_text: 'MỚI',
    description: '',
  });

  // Stock state (5 fields: tài khoản|mật khẩu, ảnh, loại [reg, log, tui_mu], giá, Ghi chú)
  const [selectedProdId, setSelectedProdId] = useState<number>(0);
  const [stockFilterType, setStockFilterType] = useState<string>('');
  const [stockStatusFilter, setStockStatusFilter] = useState<string>('');
  const [stockCheckFilter, setStockCheckFilter] = useState<string>('');
  const [stockSearch, setStockSearch] = useState<string>('');
  const [stockPage, setStockPage] = useState<number>(1);
  const [stockTotal, setStockTotal] = useState<number>(0);
  const [stockTotalPages, setStockTotalPages] = useState<number>(1);
  const [stockItems, setStockItems] = useState<StockDetailItem[]>([]);
  const [stockLoading, setStockLoading] = useState(false);
  const stockSectionRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [viewingStock, setViewingStock] = useState<StockDetailItem | null>(null);
  const [checkingStockIds, setCheckingStockIds] = useState<Record<number, boolean>>({});
  const [batchChecking, setBatchChecking] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ checked: number; total: number; live: number } | null>(null);
  const stopBatchRef = useRef(false);
  const [singleAcc, setSingleAcc] = useState({
    credentials: '',
    previewImage: '/art/demo-acc.jpg',
    accountType: 'log' as 'reg' | 'log' | 'tui_mu',
    price: 0,
    note: '',
    rankInfo: 'Cao Thủ',
    skinsCount: 150,
    championsCount: 110,
  });
  const [bulkLines, setBulkLines] = useState('');
  const [submittingStock, setSubmittingStock] = useState(false);
  const [stockNotice, setStockNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  function resetStockForm() {
    if (pendingAccFile) {
      URL.revokeObjectURL(pendingAccFile.previewUrl);
      setPendingAccFile(null);
    }
    setSingleAcc((prev) => ({
      ...prev,
      credentials: '',
      previewImage: '/art/demo-acc.jpg',
      price: 0,
      note: '',
    }));
    setBulkLines('');
  }
  const [editingStock, setEditingStock] = useState<{
    id: number;
    credentials: string;
    previewImage: string;
    accountType: 'reg' | 'log' | 'tui_mu';
    price: number;
    note: string;
  } | null>(null);

  // Deposits state
  const [deposits, setDeposits] = useState<
    Array<{
      id: number;
      username: string;
      method: string;
      amount: number;
      detail_plain: string;
      status: string;
      created_at: string;
    }>
  >([]);
  const [depStatusFilter, setDepStatusFilter] = useState('');
  const [depMethodFilter, setDepMethodFilter] = useState('');
  const [depSearch, setDepSearch] = useState('');
  const [depDateFrom, setDepDateFrom] = useState('');
  const [depDateTo, setDepDateTo] = useState('');
  const [depSummary, setDepSummary] = useState<{
    totalCount: number;
    filteredTotalAmount: number;
    approvedTotalAmount: number;
  }>({ totalCount: 0, filteredTotalAmount: 0, approvedTotalAmount: 0 });

  // Users state
  const [usersList, setUsersList] = useState<
    Array<{ id: number; username: string; email: string; balance: number; role: string; status: string; created_at: string }>
  >([]);
  const [userSearch, setUserSearch] = useState('');
  const [balanceDelta, setBalanceDelta] = useState<Record<number, string>>({});
  const [userDetail, setUserDetail] = useState<{
    user: {
      id: number;
      username: string;
      email: string;
      balance: number;
      commission_balance: number;
      role: string;
      ref_code: string;
      status: string;
      created_at: string;
    };
    orders: Array<{ id: number; order_code: string; price: number; status: string; created_at: string; product_name: string; item_code?: string }>;
    deposits: Array<{ id: number; method: string; amount: number; transfer_code: string; status: string; created_at: string }>;
    ctvStats: {
      availableCount: number;
      soldCount: number;
      totalSaleRevenue: number;
      totalPayout: number;
      recentSales: Array<{ id: number; order_code: string; sale_price: number; seller_payout: number; created_at: string; buyer_username: string; product_name: string; item_code: string; account_type: string }>;
    };
  } | null>(null);

  // Admin Change Password Modal state
  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  // CTV Management tab state
  const [ctvData, setCtvData] = useState<{
    summary: {
      totalCtvs: number;
      totalAvailable: number;
      totalSold: number;
      totalSaleRevenue: number;
      totalPayout: number;
      totalShopFee: number;
    };
    ctvs: Array<{
      id: number;
      username: string;
      email: string;
      status: string;
      balance: number;
      created_at: string;
      available_count: number;
      sold_count: number;
      total_sale_revenue: number;
      total_payout: number;
      current_month_sale_revenue: number;
      current_month_payout: number;
    }>;
    monthlyStats: Array<{
      monthKey: string;
      monthLabel: string;
      soldCount: number;
      saleRevenue: number;
      sellerPayout: number;
      shopFee: number;
    }>;
    recentSales: Array<{
      id: number;
      order_code: string;
      sale_price: number;
      seller_payout: number;
      shop_fee: number;
      created_at: string;
      seller_id: number;
      ctv_username: string;
      buyer_id: number;
      buyer_username: string;
      product_name: string;
      item_code: string;
      account_type: string;
    }>;
  } | null>(null);

  // Orders state
  const [ordersData, setOrdersData] = useState<{
    accountOrders: Array<{ id: number; order_code: string; username: string; product_name: string; price: number; status: string; created_at: string }>;
    serviceOrders: Array<{ id: number; order_code: string; username: string; product_name: string; target_info: string; price: number; status: string }>;
    itemOrders: Array<{ id: number; order_code: string; username: string; product_name: string; quantity: number; target_info: string; price: number; status: string }>;
  }>({ accountOrders: [], serviceOrders: [], itemOrders: [] });

  // News state
  const [articles, setArticles] = useState<Array<{ id: number; title: string; summary: string; body: string; thumbnail: string; views?: number; created_at?: string }>>([]);
  const [newsForm, setNewsForm] = useState({ title: '', summary: '', body: '', thumbnail: '/art/news-security.svg' });
  const [editingNewsId, setEditingNewsId] = useState<number | null>(null);

  // Settings & Product Images state
  const [shopSettings, setShopSettings] = useState<Record<string, string>>({});
  const [productImgDrafts, setProductImgDrafts] = useState<Record<number, string>>({});
  const [pendingProductImgFiles, setPendingProductImgFiles] = useState<Record<number, { file: File; previewUrl: string }>>({});

  // Affiliate & Rewards state
  const [affData, setAffData] = useState<{
    rewards: Array<{ id: number; username: string; pool_type: string; reward_name: string; target_info: string; status: string }>;
    payouts: Array<{ id: number; username: string; amount: number; receive_info: string; status: string }>;
    affiliateRate: string;
  }>({ rewards: [], payouts: [], affiliateRate: '5' });

  // Logs state
  const [logs, setLogs] = useState<Array<{ id: number; admin_username: string; action: string; target: string; detail: string; created_at: string }>>([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [pendingAccFile, setPendingAccFile] = useState<{ file: File; previewUrl: string } | null>(null);
  const [pendingEditFile, setPendingEditFile] = useState<{ file: File; previewUrl: string; previousUrl: string } | null>(null);
  const [pendingBannerFile, setPendingBannerFile] = useState<{ file: File; previewUrl: string; previousUrl: string } | null>(null);
  const [pendingSettingFiles, setPendingSettingFiles] = useState<Record<string, { file: File; previewUrl: string }>>({});

  async function uploadImageFile(file: File): Promise<string | null> {
    setUploadingImg(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ url: string; provider?: string }>('/api/admin/upload', {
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

  useEffect(() => {
    if (!user || user.role !== 'admin') return;
    loadTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user]);

  async function fetchAdminStock(opts?: {
    productId?: number;
    page?: number;
    status?: string;
    accountType?: string;
    checkStatus?: string;
    q?: string;
  }) {
    const pid = opts?.productId !== undefined ? opts.productId : selectedProdId;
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
      const s = await apiFetch<{
        items: typeof stockItems;
        total: number;
        page: number;
        totalPages: number;
      }>(`/api/admin/stock/${pid}?${params.toString()}`);
      setStockItems(s.items);
      setStockTotal(s.total ?? s.items.length);
      setStockPage(s.page ?? page);
      setStockTotalPages(s.totalPages ?? 1);
    } finally {
      setStockLoading(false);
    }
  }

  async function loadTab(currentTab: AdminTab) {
    try {
      if (currentTab === 'overview') {
        setOverview(await apiFetch('/api/admin/overview'));
      } else if (currentTab === 'catalog' || currentTab === 'stock') {
        const res = await apiFetch<{ groups: typeof groups; products: typeof products }>('/api/admin/catalog');
        setGroups(res.groups);
        setProducts(res.products);
        if (res.groups.length && !newProd.group_id) {
          setNewProd((p) => ({ ...p, group_id: res.groups[0].id }));
        }
        if (currentTab === 'stock') {
          const nextPid = selectedProdId || res.products[0]?.id || 0;
          if (!selectedProdId && nextPid) {
            setSelectedProdId(nextPid);
          }
          await fetchAdminStock({ productId: nextPid, page: stockPage });
        }
      } else if (currentTab === 'deposits') {
        const q = new URLSearchParams();
        if (depStatusFilter) q.set('status', depStatusFilter);
        if (depMethodFilter) q.set('method', depMethodFilter);
        if (depSearch.trim()) q.set('q', depSearch.trim());
        if (depDateFrom) q.set('from', depDateFrom);
        if (depDateTo) q.set('to', depDateTo);
        const res = await apiFetch<{
          deposits: typeof deposits;
          summary?: { totalCount: number; filteredTotalAmount: number; approvedTotalAmount: number };
        }>(`/api/admin/deposits?${q.toString()}`);
        setDeposits(res.deposits);
        if (res.summary) setDepSummary(res.summary);
      } else if (currentTab === 'users') {
        const res = await apiFetch<{ users: typeof usersList }>(`/api/admin/users?q=${encodeURIComponent(userSearch)}`);
        setUsersList(res.users);
      } else if (currentTab === 'ctv_manage') {
        setCtvData(await apiFetch('/api/admin/ctv'));
      } else if (currentTab === 'orders') {
        setOrdersData(await apiFetch('/api/admin/orders'));
      } else if (currentTab === 'news') {
        const res = await apiFetch<{ articles: typeof articles }>('/api/store/news');
        setArticles(res.articles);
      } else if (currentTab === 'settings') {
        const [setRes, catRes] = await Promise.all([
          apiFetch<{ settings: Record<string, string> }>('/api/admin/settings'),
          apiFetch<{ groups: typeof groups; products: typeof products }>('/api/admin/catalog'),
        ]);
        setShopSettings(setRes.settings);
        setProducts(catRes.products);
        const imgMap: Record<number, string> = {};
        for (const p of catRes.products) imgMap[p.id] = p.image || '';
        setProductImgDrafts(imgMap);
      } else if (currentTab === 'affiliate') {
        setAffData(await apiFetch('/api/admin/affiliate-and-rewards'));
      } else if (currentTab === 'logs') {
        const res = await apiFetch<{ logs: typeof logs }>('/api/admin/logs');
        setLogs(res.logs);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi tải dữ liệu admin.');
    }
  }

  async function openUserDetail(uid: number) {
    try {
      const res = await apiFetch<NonNullable<typeof userDetail>>(`/api/admin/users/${uid}/detail`);
      setUserDetail(res);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Không tải được thông tin người dùng.');
    }
  }

  // Require authenticated Admin role; otherwise redirect 100% to /home
  if (!authReady) {
    return null;
  }
  if (!user || user.role !== 'admin') {
    return <Navigate to="/home" replace />;
  }

  const displayedStock = stockItems;

  return (
    <div className="min-h-screen flex bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-body">
      {/* Dedicated Left Sidebar (Desktop) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        } bg-slate-900 text-slate-100 border-r border-slate-800 sticky top-0 h-screen transition-all duration-200`}
      >
        <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-white" />
            </span>
            {!sidebarCollapsed && (
              <div className="leading-tight">
                <div className="font-nav font-extrabold text-sm tracking-wide text-white">ADMIN PANEL</div>
                <div className="text-[10px] text-slate-400">PostgreSQL Store</div>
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
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              title={t.label}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-lg'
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
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold text-amber-300 hover:bg-slate-800 transition cursor-pointer"
          >
            <KeyRound className="w-4 h-4 shrink-0" />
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
            {!sidebarCollapsed && <span>Đăng xuất Admin</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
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
              <span className="font-nav font-extrabold text-sm">ADMIN PANEL</span>
              <button type="button" onClick={() => setMobileOpen(false)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 space-y-1">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer ${
                    tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </nav>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/home', { replace: true });
              }}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-400 hover:bg-rose-950/50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Đăng xuất
            </button>
          </aside>
        </div>
      )}

      {/* Right Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Admin Header */}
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
                {TABS.find((x) => x.id === tab)?.label}
              </h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Chế độ quản trị độc lập (Admin chỉ truy cập trang quản trị)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPwOpen(true)}
              className="px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer"
              title="Đổi mật khẩu tài khoản Admin"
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
            <div className="px-3 py-1.5 rounded-full bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 text-xs font-bold text-violet-700 dark:text-violet-300">
              Admin: {user.username}
            </div>
          </div>
        </header>

        {/* Admin Content Body */}
        <main className="flex-1 p-4 sm:p-6 space-y-6">
          <div key={tab} className="page-enter space-y-6">
          {/* 1. OVERVIEW */}
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Doanh thu tháng này', val: formatVnd(overview.currentMonthRevenue || 0), color: 'text-emerald-600' },
                  { label: 'Tiền nạp tháng này', val: formatVnd(overview.currentMonthDeposits || 0), color: 'text-sky-600' },
                  { label: 'Tổng doanh thu bán', val: formatVnd(overview.totalRevenue), color: 'text-teal-600' },
                  { label: 'Tổng đơn hàng', val: overview.totalOrders, color: 'text-blue-600' },
                  { label: 'Thành viên', val: overview.totalUsers, color: 'text-violet-600' },
                  { label: 'Acc còn trong kho', val: overview.availableStock, color: 'text-rose-600' },
                  {
                    label: 'Lượt truy cập tháng này',
                    val: (overview.currentMonthVisits ?? 0).toLocaleString('vi-VN'),
                    sub: `Khách duy nhất: ${(overview.currentMonthUniqueVisitors ?? 0).toLocaleString('vi-VN')}`,
                    color: 'text-amber-600',
                  },
                  {
                    label: 'Tổng lượt truy cập',
                    val: (overview.totalVisits ?? 0).toLocaleString('vi-VN'),
                    color: 'text-indigo-600',
                  },
                ].map((stat, i) => (
                  <div
                    key={i}
                    className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm"
                  >
                    <div className="text-xs text-slate-500">{stat.label}</div>
                    <div className={`text-lg sm:text-xl font-extrabold mt-1 ${stat.color}`}>{stat.val}</div>
                    {'sub' in stat && stat.sub && (
                      <div className="text-[11px] text-slate-400 mt-0.5">{stat.sub}</div>
                    )}
                  </div>
                ))}
              </div>

              {/* Thống kê doanh thu theo tháng */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-nav font-bold flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-blue-600" />
                    THỐNG KÊ DOANH THU & NẠP TIỀN THEO THÁNG
                  </h3>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Doanh thu bán acc
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-blue-600">
                      <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Tổng nạp đã duyệt
                    </span>
                  </div>
                </div>

                {(() => {
                  const rows = overview.monthlyStats || [];
                  const chartRows = [...rows]
                    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
                    .slice(-6);
                  const rawMax = Math.max(
                    0,
                    ...chartRows.map((r) => Math.max(r.orderRevenue, r.depositTotal))
                  );
                  const maxVal = rawMax > 0 ? rawMax : 100000;
                  const formatShort = (v: number) => {
                    if (v <= 0) return '0';
                    if (v >= 1_000_000) return `${Number((v / 1_000_000).toFixed(1))}tr`;
                    if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
                    return `${v}đ`;
                  };
                  const yTicks = [1, 0.75, 0.5, 0.25, 0];

                  return (
                    <div className="space-y-6">
                      {/* Biểu đồ cột đứng so sánh các tháng */}
                      <div className="pt-2">
                        <div className="flex">
                          {/* Trục Y */}
                          <div className="w-12 sm:w-14 pr-2 h-56 flex flex-col justify-between text-right text-[10px] font-semibold text-slate-400 select-none">
                            {yTicks.map((ratio) => (
                              <span key={ratio}>{formatShort(Math.round(maxVal * ratio))}</span>
                            ))}
                          </div>

                          {/* Vùng cột & lưới ngang */}
                          <div className="flex-1 relative h-56 border-l border-b border-slate-200 dark:border-slate-700">
                            {/* Đường kẻ ngang */}
                            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                              {yTicks.map((ratio) => (
                                <div
                                  key={`grid-${ratio}`}
                                  className="w-full border-t border-dashed border-slate-200/80 dark:border-slate-800"
                                />
                              ))}
                            </div>

                            {/* Các nhóm cột theo tháng */}
                            <div className="relative z-10 h-full grid grid-cols-6 gap-2 sm:gap-4 px-2 sm:px-4 items-end">
                              {chartRows.map((m) => {
                                const revPct =
                                  m.orderRevenue > 0
                                    ? Math.max(4, Math.round((m.orderRevenue / maxVal) * 100))
                                    : 0;
                                const depPct =
                                  m.depositTotal > 0
                                    ? Math.max(4, Math.round((m.depositTotal / maxVal) * 100))
                                    : 0;

                                return (
                                  <div
                                    key={`col-${m.monthKey}`}
                                    className="group relative h-full flex items-end justify-center gap-1 sm:gap-2 pb-[1px]"
                                  >
                                    {/* Tooltip khi rê chuột */}
                                    <div className="hidden group-hover:block absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-20 whitespace-nowrap rounded-xl bg-slate-900 text-white px-3 py-2 text-[11px] shadow-xl border border-slate-700 pointer-events-none">
                                      <div className="font-extrabold text-amber-300 mb-0.5">
                                        Tháng {m.monthLabel}
                                      </div>
                                      <div>
                                        Bán acc: <strong className="text-emerald-400">{formatVnd(m.orderRevenue)}</strong> ({m.orderCount} đơn)
                                      </div>
                                      <div>
                                        Nạp tiền: <strong className="text-sky-400">{formatVnd(m.depositTotal)}</strong> ({m.depositCount} gd)
                                      </div>
                                    </div>

                                    {/* Cột Doanh thu bán acc */}
                                    <div className="w-4 sm:w-7 h-full flex flex-col justify-end items-center">
                                      {m.orderRevenue > 0 && (
                                        <span className="text-[9px] sm:text-[10px] font-bold text-emerald-600 dark:text-emerald-400 mb-1">
                                          {formatShort(m.orderRevenue)}
                                        </span>
                                      )}
                                      <div
                                        className="w-full rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400 transition-all duration-500 shadow-sm min-h-[2px]"
                                        style={{ height: revPct > 0 ? `${revPct}%` : '2px', opacity: revPct > 0 ? 1 : 0.2 }}
                                      />
                                    </div>

                                    {/* Cột Tổng nạp đã duyệt */}
                                    <div className="w-4 sm:w-7 h-full flex flex-col justify-end items-center">
                                      {m.depositTotal > 0 && (
                                        <span className="text-[9px] sm:text-[10px] font-bold text-blue-600 dark:text-blue-400 mb-1">
                                          {formatShort(m.depositTotal)}
                                        </span>
                                      )}
                                      <div
                                        className="w-full rounded-t-md bg-gradient-to-t from-blue-600 to-sky-400 transition-all duration-500 shadow-sm min-h-[2px]"
                                        style={{ height: depPct > 0 ? `${depPct}%` : '2px', opacity: depPct > 0 ? 1 : 0.2 }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Nhãn trục X (các tháng) */}
                        <div className="flex mt-2">
                          <div className="w-12 sm:w-14 shrink-0" />
                          <div className="flex-1 grid grid-cols-6 gap-2 sm:gap-4 px-2 sm:px-4 text-center">
                            {chartRows.map((m) => (
                              <div key={`lbl-${m.monthKey}`} className="text-[10px] sm:text-xs font-bold text-slate-600 dark:text-slate-300">
                                T{m.monthLabel}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="overflow-x-auto pt-2 border-t border-slate-100 dark:border-slate-800">
                        <table className="w-full text-xs sm:text-sm text-left">
                          <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                            <tr>
                              <th className="px-3 py-2.5">Tháng</th>
                              <th className="px-3 py-2.5">Số đơn bán</th>
                              <th className="px-3 py-2.5">Doanh thu bán acc</th>
                              <th className="px-3 py-2.5">Số lượt nạp duyệt</th>
                              <th className="px-3 py-2.5">Tổng tiền nạp</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {rows.map((m) => (
                              <tr key={`tbl-${m.monthKey}`}>
                                <td className="px-3 py-2.5 font-bold">Tháng {m.monthLabel}</td>
                                <td className="px-3 py-2.5">{m.orderCount}</td>
                                <td className="px-3 py-2.5 font-bold text-emerald-600">{formatVnd(m.orderRevenue)}</td>
                                <td className="px-3 py-2.5">{m.depositCount}</td>
                                <td className="px-3 py-2.5 font-bold text-blue-600">{formatVnd(m.depositTotal)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Thống kê lượt truy cập theo tháng */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-nav font-bold flex items-center gap-2">
                    <Eye className="w-5 h-5 text-amber-500" />
                    THỐNG KÊ LƯỢT TRUY CẬP THEO THÁNG
                  </h3>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Tổng lượt truy cập
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-violet-600">
                      <span className="w-2.5 h-2.5 rounded-sm bg-violet-500" /> Khách duy nhất
                    </span>
                  </div>
                </div>

                {(() => {
                  const rows = overview.monthlyStats || [];
                  const chartRows = [...rows]
                    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
                    .slice(-6);
                  const rawMax = Math.max(
                    0,
                    ...chartRows.map((r) => Math.max(r.visits || 0, r.uniqueVisitors || 0))
                  );
                  const maxVisit = rawMax > 0 ? rawMax : 10;
                  const yTicks = [1, 0.75, 0.5, 0.25, 0];

                  return (
                    <div className="space-y-5">
                      <div className="pt-2">
                        <div className="flex">
                          <div className="w-12 sm:w-14 pr-2 h-48 flex flex-col justify-between text-right text-[10px] font-semibold text-slate-400 select-none">
                            {yTicks.map((ratio) => (
                              <span key={`vtick-${ratio}`}>{Math.round(maxVisit * ratio).toLocaleString('vi-VN')}</span>
                            ))}
                          </div>
                          <div className="flex-1 relative h-48 border-l border-b border-slate-200 dark:border-slate-700">
                            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                              {yTicks.map((ratio) => (
                                <div
                                  key={`vgrid-${ratio}`}
                                  className="w-full border-t border-dashed border-slate-200/80 dark:border-slate-800"
                                />
                              ))}
                            </div>
                            <div className="relative z-10 h-full grid grid-cols-6 gap-2 sm:gap-4 px-2 sm:px-4 items-end">
                              {chartRows.map((m) => {
                                const v = m.visits || 0;
                                const u = m.uniqueVisitors || 0;
                                const vPct = v > 0 ? Math.max(5, Math.round((v / maxVisit) * 100)) : 0;
                                const uPct = u > 0 ? Math.max(5, Math.round((u / maxVisit) * 100)) : 0;
                                return (
                                  <div
                                    key={`vcol-${m.monthKey}`}
                                    className="group relative h-full flex items-end justify-center gap-1 sm:gap-2 pb-[1px]"
                                  >
                                    <div className="hidden group-hover:block absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-20 whitespace-nowrap rounded-xl bg-slate-900 text-white px-3 py-2 text-[11px] shadow-xl border border-slate-700 pointer-events-none">
                                      <div className="font-extrabold text-amber-300 mb-0.5">
                                        Tháng {m.monthLabel}
                                      </div>
                                      <div>Lượt truy cập: <strong className="text-amber-400">{v.toLocaleString('vi-VN')}</strong></div>
                                      <div>Khách duy nhất: <strong className="text-violet-300">{u.toLocaleString('vi-VN')}</strong></div>
                                    </div>
                                    <div className="w-4 sm:w-7 h-full flex flex-col justify-end items-center">
                                      {v > 0 && (
                                        <span className="text-[9px] sm:text-[10px] font-bold text-amber-600 dark:text-amber-400 mb-1">
                                          {v.toLocaleString('vi-VN')}
                                        </span>
                                      )}
                                      <div
                                        className="w-full rounded-t-md bg-gradient-to-t from-amber-600 to-amber-400 transition-all duration-500 shadow-sm min-h-[2px]"
                                        style={{ height: vPct > 0 ? `${vPct}%` : '2px', opacity: vPct > 0 ? 1 : 0.2 }}
                                      />
                                    </div>
                                    <div className="w-4 sm:w-7 h-full flex flex-col justify-end items-center">
                                      {u > 0 && (
                                        <span className="text-[9px] sm:text-[10px] font-bold text-violet-600 dark:text-violet-400 mb-1">
                                          {u.toLocaleString('vi-VN')}
                                        </span>
                                      )}
                                      <div
                                        className="w-full rounded-t-md bg-gradient-to-t from-violet-600 to-fuchsia-400 transition-all duration-500 shadow-sm min-h-[2px]"
                                        style={{ height: uPct > 0 ? `${uPct}%` : '2px', opacity: uPct > 0 ? 1 : 0.2 }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                        <div className="flex mt-2">
                          <div className="w-12 sm:w-14 shrink-0" />
                          <div className="flex-1 grid grid-cols-6 gap-2 sm:gap-4 px-2 sm:px-4 text-center">
                            {chartRows.map((m) => (
                              <div key={`vlbl-${m.monthKey}`} className="text-[10px] sm:text-xs font-bold text-slate-600 dark:text-slate-300">
                                T{m.monthLabel}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="overflow-x-auto pt-2 border-t border-slate-100 dark:border-slate-800">
                        <table className="w-full text-xs sm:text-sm text-left">
                          <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                            <tr>
                              <th className="px-3 py-2.5">Tháng</th>
                              <th className="px-3 py-2.5">Tổng lượt truy cập</th>
                              <th className="px-3 py-2.5">Khách truy cập duy nhất</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {rows.map((m) => (
                              <tr key={`vtbl-${m.monthKey}`}>
                                <td className="px-3 py-2.5 font-bold">Tháng {m.monthLabel}</td>
                                <td className="px-3 py-2.5 font-bold text-amber-600">{(m.visits || 0).toLocaleString('vi-VN')}</td>
                                <td className="px-3 py-2.5 font-bold text-violet-600">{(m.uniqueVisitors || 0).toLocaleString('vi-VN')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
                <h3 className="font-nav font-bold mb-3">HOẠT ĐỘNG ADMIN GẦN NHẤT</h3>
                <div className="space-y-2 text-xs">
                  {overview.recentLogs.map((l) => (
                    <div
                      key={l.id}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 flex flex-wrap justify-between gap-2"
                    >
                      <span>
                        <strong className="text-blue-600 dark:text-blue-400">{l.admin_username}</strong> •{' '}
                        <span className="font-semibold">{l.action}</span> ({l.target}): {l.detail}
                      </span>
                      <span className="text-slate-400">{String(l.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 2. CATALOG */}
          {tab === 'catalog' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-nav font-bold">THÊM NHÓM SẢN PHẨM</h3>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="Tên nhóm..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                    <input
                      type="number"
                      value={newGroupSort}
                      onChange={(e) => setNewGroupSort(Number(e.target.value))}
                      className="w-20 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!newGroupName.trim()) return;
                        await apiFetch('/api/admin/groups', {
                          method: 'POST',
                          body: JSON.stringify({ name: newGroupName, sort: newGroupSort }),
                        });
                        setNewGroupName('');
                        pushToast('success', 'Đã thêm nhóm!');
                        loadTab('catalog');
                      }}
                      className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Thêm
                    </button>
                  </div>
                  <div className="space-y-1.5 pt-2">
                    {groups.map((g) => (
                      <div
                        key={g.id}
                        className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs"
                      >
                        <span>
                          <strong>#{g.sort}</strong> {g.name}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/groups/${g.id}`, { method: 'DELETE' });
                            pushToast('info', 'Đã xóa nhóm');
                            loadTab('catalog');
                          }}
                          className="text-red-500 hover:underline cursor-pointer"
                        >
                          Xóa
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-nav font-bold">THÊM SẢN PHẨM / DANH MỤC</h3>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <select
                      value={newProd.group_id}
                      onChange={(e) => setNewProd({ ...newProd, group_id: Number(e.target.value) })}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newProd.account_type_default}
                      onChange={(e) => setNewProd({ ...newProd, account_type_default: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="log">Loại: LOG</option>
                      <option value="reg">Loại: REG</option>
                      <option value="tui_mu">Loại: Túi Mù</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Tên sản phẩm..."
                      value={newProd.name}
                      onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                      className="col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    {newProd.type !== 'account_select' && (
                      <input
                        type="number"
                        placeholder="Giá bán (VNĐ)"
                        value={newProd.price}
                        onChange={(e) => setNewProd({ ...newProd, price: Number(e.target.value) })}
                        className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      />
                    )}
                    <select
                      value={newProd.type}
                      onChange={(e) => setNewProd({ ...newProd, type: e.target.value })}
                      className={`${
                        newProd.type === 'account_select' ? 'col-span-2' : ''
                      } px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800`}
                    >
                      <option value="account_select">Tài khoản tự chọn</option>
                      <option value="blind_bag">Túi mù ngẫu nhiên</option>
                      <option value="item">Vật phẩm</option>
                      <option value="service">Dịch vụ</option>
                    </select>
                    <div className="col-span-2 flex gap-2 items-center">
                      <input
                        type="text"
                        placeholder="URL ảnh đại diện mục..."
                        value={newProd.image}
                        onChange={(e) => setNewProd({ ...newProd, image: e.target.value })}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      />
                      <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center gap-1 cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" /> Chọn ảnh
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          disabled={uploadingImg}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await uploadImageFile(f);
                            if (url) setNewProd((prev) => ({ ...prev, image: url }));
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newProd.name.trim()) return;
                      await apiFetch('/api/admin/products', {
                        method: 'POST',
                        body: JSON.stringify({
                          ...newProd,
                          price: newProd.type === 'account_select' ? 0 : newProd.price,
                        }),
                      });
                      setNewProd({ ...newProd, name: '' });
                      pushToast('success', 'Đã thêm sản phẩm!');
                      loadTab('catalog');
                    }}
                    className="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer"
                  >
                    + TẠO SẢN PHẨM
                  </button>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3">Nhóm</th>
                      <th className="px-4 py-3">Loại</th>
                      <th className="px-4 py-3">Kho (Còn/Bán)</th>
                      <th className="px-4 py-3">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-bold">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={p.image || '/art/demo-acc.jpg'}
                              alt={p.name}
                              className="w-12 h-9 object-contain rounded border border-slate-200 dark:border-slate-700 bg-slate-950 shrink-0"
                            />
                            <div>
                              <div>{p.name}</div>
                              <div className="text-[11px] text-slate-400">/{p.slug}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">{p.group_name}</td>
                        <td className="px-4 py-3 text-xs uppercase font-semibold">{p.account_type_default}</td>
                        <td className="px-4 py-3 text-xs">
                          <span className="text-emerald-600 font-bold">{p.available_stock}</span> / {p.sold_stock}
                        </td>
                        <td className="px-4 py-3 flex items-center gap-2">
                          <label className="px-2.5 py-1 rounded bg-violet-50 text-violet-700 font-bold text-xs cursor-pointer hover:bg-violet-100">
                            Đổi ảnh
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="hidden"
                              disabled={uploadingImg}
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const url = await uploadImageFile(f);
                                if (url) {
                                  await apiFetch(`/api/admin/products/${p.id}/image`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ image: url }),
                                  });
                                  pushToast('success', `Đã đổi ảnh mục "${p.name}"!`);
                                  loadTab('catalog');
                                }
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProdId(p.id);
                              setStockPage(1);
                              setTab('stock');
                            }}
                            className="px-2.5 py-1 rounded bg-blue-50 text-blue-600 font-bold text-xs cursor-pointer"
                          >
                            Mở kho
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/products/${p.id}`, { method: 'DELETE' });
                              pushToast('info', 'Đã xóa sản phẩm');
                              loadTab('catalog');
                            }}
                            className="p-1 text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. STOCK MANAGEMENT (5 Fields: tài khoản|mật khẩu, ảnh, loại [reg,log,túi mù], giá, Ghi chú) */}
          {tab === 'stock' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Add Single Game Account */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-nav font-bold text-sm uppercase text-blue-600">
                    + THÊM 1 TÀI KHOẢN GAME (ĐẦY ĐỦ 5 TRƯỜNG)
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="col-span-2">
                      <label className="block font-bold mb-1">Danh mục sản phẩm</label>
                      <select
                        value={selectedProdId || products[0]?.id || 1}
                        onChange={(e) => {
                          const nextPid = Number(e.target.value);
                          setSelectedProdId(nextPid);
                          setStockPage(1);
                          fetchAdminStock({ productId: nextPid, page: 1 });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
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
                          setSingleAcc({ ...singleAcc, accountType: e.target.value as 'reg' | 'log' | 'tui_mu' })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="reg">reg</option>
                        <option value="log">log</option>
                        <option value="tui_mu">túi mù</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold mb-1">Giá (VNĐ)</label>
                      <input
                        type="number"
                        min={1000}
                        placeholder="Nhập giá (VNĐ)..."
                        value={singleAcc.price || ''}
                        onChange={(e) => setSingleAcc({ ...singleAcc, price: Number(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      />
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
                              if (file.size > 10 * 1024 * 1024) {
                                const msg = 'Ảnh vượt quá giới hạn 10MB, vui lòng chọn ảnh nhỏ hơn.';
                                setStockNotice({ type: 'error', text: msg });
                                pushToast('error', msg);
                                e.target.value = '';
                                return;
                              }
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
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                        stockNotice.type === 'error'
                          ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      <span>{stockNotice.text}</span>
                      <button
                        type="button"
                        onClick={() => setStockNotice(null)}
                        className="opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={uploadingImg || submittingStock}
                    onClick={async () => {
                      const pid = selectedProdId || products[0]?.id;
                      if (!pid) {
                        const msg = 'Chưa có danh mục sản phẩm hợp lệ, vui lòng tải lại trang.';
                        setStockNotice({ type: 'error', text: msg });
                        pushToast('error', msg);
                        return;
                      }
                      if (!singleAcc.credentials.trim() || !singleAcc.credentials.includes('|')) {
                        const msg = 'Vui lòng nhập tài khoản đúng định dạng: tài khoản|mật khẩu';
                        setStockNotice({ type: 'error', text: msg });
                        pushToast('error', msg);
                        return;
                      }
                      if (!Number.isFinite(Number(singleAcc.price)) || Number(singleAcc.price) <= 0) {
                        const msg = 'Vui lòng nhập Giá (VNĐ) lớn hơn 0 trước khi đăng.';
                        setStockNotice({ type: 'error', text: msg });
                        pushToast('error', msg);
                        return;
                      }
                      setSubmittingStock(true);
                      setStockNotice(null);
                      try {
                        let finalImg = singleAcc.previewImage;
                        if (pendingAccFile) {
                          const uploadedUrl = await uploadImageFile(pendingAccFile.file);
                          if (!uploadedUrl) {
                            setStockNotice({ type: 'error', text: 'Tải ảnh lên thất bại, vui lòng thử lại hoặc chọn ảnh khác.' });
                            return;
                          }
                          finalImg = uploadedUrl;
                        }
                        const res = await apiFetch<{ id: number; itemCode: string }>('/api/admin/stock/create', {
                          method: 'POST',
                          body: JSON.stringify({ productId: pid, ...singleAcc, previewImage: finalImg }),
                        });
                        const msg = `Đã tải acc #${res.itemCode} lên kho thành công!`;
                        resetStockForm();
                        setStockNotice({ type: 'success', text: msg });
                        pushToast('success', msg);
                        await loadTab('stock');
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : 'Lỗi thêm tài khoản vào kho.';
                        setStockNotice({ type: 'error', text: msg });
                        pushToast('error', msg);
                      } finally {
                        setSubmittingStock(false);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                  >
                    {uploadingImg ? 'ĐANG TẢI ẢNH LÊN...' : submittingStock ? 'ĐANG LƯU...' : '+ LƯU TÀI KHOẢN VÀO KHO'}
                  </button>
                </div>

                {/* Bulk Import */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between">
                  <div className="space-y-3">
                    <h3 className="font-nav font-bold text-sm uppercase">NHẬP KHO HÀNG LOẠT</h3>
                    <p className="text-xs text-slate-500">
                      Mỗi dòng 1 cặp <code>tài khoản|mật khẩu</code>, tự động dùng ảnh, loại, giá và ghi chú đang chọn bên trái.
                    </p>
                    <textarea
                      rows={7}
                      value={bulkLines}
                      onChange={(e) => setBulkLines(e.target.value)}
                      placeholder={'acc_demo_01|Pass@123\nacc_demo_02|Pass@456'}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={uploadingImg || submittingStock}
                    onClick={async () => {
                      const pid = selectedProdId || products[0]?.id;
                      if (!pid) {
                        const msg = 'Chưa có danh mục sản phẩm hợp lệ, vui lòng tải lại trang.';
                        setStockNotice({ type: 'error', text: msg });
                        pushToast('error', msg);
                        return;
                      }
                      const validLines = bulkLines
                        .split(/\r?\n/)
                        .map((l) => l.trim())
                        .filter((l) => l.includes('|'));
                      if (!validLines.length) {
                        const msg = 'Vui lòng nhập ít nhất 1 dòng tài khoản|mật khẩu hợp lệ ở ô bên trên.';
                        setStockNotice({ type: 'error', text: msg });
                        pushToast('error', msg);
                        return;
                      }
                      if (!Number.isFinite(Number(singleAcc.price)) || Number(singleAcc.price) <= 0) {
                        const msg = 'Vui lòng nhập Giá (VNĐ) ở cột bên trái lớn hơn 0 trước khi nhập hàng loạt.';
                        setStockNotice({ type: 'error', text: msg });
                        pushToast('error', msg);
                        return;
                      }
                      setSubmittingStock(true);
                      setStockNotice(null);
                      try {
                        let finalImg = singleAcc.previewImage;
                        if (pendingAccFile) {
                          const uploadedUrl = await uploadImageFile(pendingAccFile.file);
                          if (!uploadedUrl) {
                            setStockNotice({ type: 'error', text: 'Tải ảnh lên thất bại, vui lòng thử lại hoặc chọn ảnh khác.' });
                            return;
                          }
                          finalImg = uploadedUrl;
                        }
                        const res = await apiFetch<{ count: number }>('/api/admin/stock/bulk', {
                          method: 'POST',
                          body: JSON.stringify({
                            productId: pid,
                            lines: validLines.join('\n'),
                            accountType: singleAcc.accountType,
                            price: singleAcc.price,
                            previewImage: finalImg,
                            note: singleAcc.note,
                          }),
                        });
                        const msg = `Đã tải lên thành công ${res.count} tài khoản vào kho!`;
                        resetStockForm();
                        setStockNotice({ type: 'success', text: msg });
                        pushToast('success', msg);
                        await loadTab('stock');
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : 'Lỗi nhập kho hàng loạt.';
                        setStockNotice({ type: 'error', text: msg });
                        pushToast('error', msg);
                      } finally {
                        setSubmittingStock(false);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                  >
                    {uploadingImg ? 'ĐANG TẢI ẢNH LÊN...' : submittingStock ? 'ĐANG NHẬP KHO...' : 'NHẬP HÀNG LOẠT VÀO POSTGRESQL'}
                  </button>
                </div>
              </div>

              {/* Filter & List Stock */}
              <div
                ref={stockSectionRef}
                className="scroll-mt-4 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold">Lọc loại:</span>
                    {[
                      { id: '', label: 'Tất cả' },
                      { id: 'reg', label: 'REG' },
                      { id: 'log', label: 'LOG' },
                      { id: 'tui_mu', label: 'TÚI MÙ' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setStockFilterType(opt.id);
                          setStockPage(1);
                          fetchAdminStock({ accountType: opt.id, page: 1 });
                        }}
                        className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                          stockFilterType === opt.id
                            ? 'bg-blue-600 text-white'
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
                        fetchAdminStock({ status: val, page: 1 });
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
                        fetchAdminStock({ checkStatus: val, page: 1 });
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
                          fetchAdminStock({ q: val, page: 1 });
                        }, 350);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                          setStockPage(1);
                          fetchAdminStock({ q: stockSearch, page: 1 });
                        }
                      }}
                      placeholder="Tìm mã #, tài khoản, CTV, ghi chú..."
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 w-52"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                        setStockPage(1);
                        fetchAdminStock({ q: stockSearch, page: 1 });
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      {stockLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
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
                          fetchAdminStock({ accountType: '', status: '', checkStatus: '', q: '', page: 1 });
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
                            idsEndpoint: `/api/admin/stock/${selectedProdId}/available-ids?${params.toString()}`,
                            batchEndpoint: '/api/admin/stock/check-batch',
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
                          await fetchAdminStock();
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
                    <button
                      type="button"
                      onClick={async () => {
                        setSelectedProdId(0);
                        setStockPage(1);
                        await fetchAdminStock({ productId: 0, page: 1 });
                      }}
                      className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      Xem toàn bộ kho ({stockTotal})
                    </button>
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
                        <th className="px-3 py-2.5 whitespace-nowrap">Giá</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Check nhanh (1001/1003)</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Ghi chú</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Trạng thái</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedStock.map((s) => {
                        const isChecking = Boolean(checkingStockIds[s.id]);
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
                          <td className="px-3 py-2.5 align-middle min-w-[210px] max-w-[240px]">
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
                                <div className="text-[10px] text-slate-400 truncate">
                                  {s.product_name || '—'}
                                </div>
                                {s.seller_username && (
                                  <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 truncate">
                                    CTV: {s.seller_username} ({formatVnd(s.seller_price || 0)})
                                  </div>
                                )}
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
                                className="block w-full text-left text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5 hover:text-blue-600 cursor-pointer"
                              >
                                {s.check_message}
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-2.5 align-middle max-w-[170px]">
                            <button
                              type="button"
                              onClick={() => setViewingStock(s)}
                              title="Bấm để xem ghi chú đầy đủ"
                              className="block w-full text-left truncate text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
                            >
                              {s.note || '—'}
                            </button>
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
                                      setCheckingStockIds((prev) => ({ ...prev, [s.id]: true }));
                                      try {
                                        const res = await apiFetch<{
                                          check_status: string;
                                          check_message: string;
                                          checked_at: string;
                                        }>(`/api/admin/stock/${s.id}/check`, { method: 'POST' });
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
                                        setCheckingStockIds((prev) => {
                                          const next = { ...prev };
                                          delete next[s.id];
                                          return next;
                                        });
                                      }
                                    }}
                                    className="text-amber-600 hover:text-amber-700 cursor-pointer disabled:opacity-50"
                                    title="Check nhanh (Gateway 1001/1003)"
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
                                        accountType: (s.account_type as 'reg' | 'log' | 'tui_mu') || 'log',
                                        price: s.price,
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
                                      await apiFetch(`/api/admin/stock/${s.id}`, { method: 'DELETE' });
                                      pushToast('info', 'Đã xóa khỏi kho');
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
                    </tbody>
                  </table>
                </div>

                <Pagination
                  page={stockPage}
                  totalPages={stockTotalPages}
                  totalItems={stockTotal}
                  onPageChange={(p) => {
                    fetchAdminStock({ page: p });
                    stockSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              </div>

              <StockDetailModal
                item={viewingStock}
                onClose={() => setViewingStock(null)}
                onEdit={
                  viewingStock
                    ? () =>
                        setEditingStock({
                          id: viewingStock.id,
                          credentials: viewingStock.data_plain,
                          previewImage: viewingStock.preview_image,
                          accountType: (viewingStock.account_type as 'reg' | 'log' | 'tui_mu') || 'log',
                          price: viewingStock.price,
                          note: viewingStock.note,
                        })
                    : undefined
                }
              />

              {/* Edit Stock Modal */}
              {editingStock && (
                <div className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4">
                  <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-3 border border-slate-200 dark:border-slate-700 shadow-2xl text-xs">
                    <h3 className="font-nav font-bold text-base">SỬA THÔNG TIN TÀI KHOẢN #{editingStock.id}</h3>
                    <div>
                      <label className="block font-bold mb-1">Tài khoản|Mật khẩu</label>
                      <input
                        type="text"
                        value={editingStock.credentials}
                        onChange={(e) => setEditingStock({ ...editingStock, credentials: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold mb-1">Loại</label>
                        <select
                          value={editingStock.accountType}
                          onChange={(e) =>
                            setEditingStock({
                              ...editingStock,
                              accountType: e.target.value as 'reg' | 'log' | 'tui_mu',
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        >
                          <option value="reg">reg</option>
                          <option value="log">log</option>
                          <option value="tui_mu">tui_mu</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold mb-1">Giá (VNĐ)</label>
                        <input
                          type="number"
                          value={editingStock.price}
                          onChange={(e) => setEditingStock({ ...editingStock, price: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="block font-bold mb-1">Ảnh</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={pendingEditFile ? pendingEditFile.file.name : editingStock.previewImage}
                          readOnly={Boolean(pendingEditFile)}
                          onChange={(e) => setEditingStock({ ...editingStock, previewImage: e.target.value })}
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        />
                        <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center gap-1 cursor-pointer shrink-0">
                          <Upload className="w-3.5 h-3.5" /> Chọn ảnh
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            disabled={uploadingImg}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              if (pendingEditFile) URL.revokeObjectURL(pendingEditFile.previewUrl);
                              const previewUrl = URL.createObjectURL(file);
                              setPendingEditFile({
                                file,
                                previewUrl,
                                previousUrl: pendingEditFile?.previousUrl || editingStock.previewImage,
                              });
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                      {(pendingEditFile?.previewUrl || editingStock.previewImage) && (
                        <div className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center gap-3">
                          <img
                            src={pendingEditFile?.previewUrl || editingStock.previewImage}
                            alt="Xem trước"
                            className="w-28 h-16 object-cover rounded-lg border border-slate-300 shrink-0 bg-slate-950"
                          />
                          <div className="flex-1 min-w-0 text-xs text-slate-700 dark:text-slate-200 break-all line-clamp-2">
                            {pendingEditFile ? pendingEditFile.file.name : editingStock.previewImage}
                          </div>
                          {pendingEditFile && (
                            <button
                              type="button"
                              onClick={() => {
                                URL.revokeObjectURL(pendingEditFile.previewUrl);
                                setPendingEditFile(null);
                              }}
                              className="px-2 py-1 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" /> Xóa
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Ghi chú</label>
                      <textarea
                        rows={2}
                        value={editingStock.note}
                        onChange={(e) => setEditingStock({ ...editingStock, note: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      />
                    </div>
                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (pendingEditFile) {
                            URL.revokeObjectURL(pendingEditFile.previewUrl);
                            setPendingEditFile(null);
                          }
                          setEditingStock(null);
                        }}
                        className="flex-1 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={uploadingImg}
                        onClick={async () => {
                          let finalImg = editingStock.previewImage;
                          if (pendingEditFile) {
                            const uploadedUrl = await uploadImageFile(pendingEditFile.file);
                            if (!uploadedUrl) return;
                            finalImg = uploadedUrl;
                            URL.revokeObjectURL(pendingEditFile.previewUrl);
                            setPendingEditFile(null);
                          }
                          await apiFetch(`/api/admin/stock/${editingStock.id}`, {
                            method: 'PUT',
                            body: JSON.stringify({ ...editingStock, previewImage: finalImg }),
                          });
                          setEditingStock(null);
                          pushToast('success', 'Đã cập nhật tài khoản!');
                          loadTab('stock');
                        }}
                        className="flex-1 py-2 rounded-xl bg-blue-600 text-white font-bold cursor-pointer disabled:opacity-60"
                      >
                        {uploadingImg ? 'Đang tải ảnh...' : 'Lưu thay đổi'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. DEPOSITS (TỔNG LỊCH SỬ NẠP) */}
          {tab === 'deposits' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500">Số giao dịch theo bộ lọc</div>
                  <div className="text-xl font-extrabold text-slate-800 dark:text-white mt-0.5">
                    {depSummary.totalCount}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500">Tổng tiền ĐÃ DUYỆT</div>
                  <div className="text-xl font-extrabold text-emerald-600 mt-0.5">
                    {formatVnd(depSummary.approvedTotalAmount)}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500">Tổng giá trị bộ lọc</div>
                  <div className="text-xl font-extrabold text-blue-600 mt-0.5">
                    {formatVnd(depSummary.filteredTotalAmount)}
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-2.5 text-xs">
                <div className="flex-1 min-w-[200px]">
                  <label className="block font-bold mb-1 text-slate-500">Tìm theo User hoặc Mã nội dung</label>
                  <input
                    type="text"
                    value={depSearch}
                    onChange={(e) => setDepSearch(e.target.value)}
                    placeholder="Nhập username hoặc mã SM5..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-500">Từ ngày</label>
                  <input
                    type="date"
                    value={depDateFrom}
                    onChange={(e) => setDepDateFrom(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-500">Đến ngày</label>
                  <input
                    type="date"
                    value={depDateTo}
                    onChange={(e) => setDepDateTo(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-500">Trạng thái</label>
                  <select
                    value={depStatusFilter}
                    onChange={(e) => setDepStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="">Tất cả</option>
                    <option value="pending">Chờ duyệt</option>
                    <option value="approved">Đã duyệt</option>
                    <option value="rejected">Từ chối</option>
                    <option value="expired">Hết hạn</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => loadTab('deposits')}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" /> Tìm / Lọc
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setDepSearch('');
                    setDepDateFrom('');
                    setDepDateTo('');
                    setDepStatusFilter('');
                    setDepMethodFilter('');
                    const res = await apiFetch<{
                      deposits: typeof deposits;
                      summary?: { totalCount: number; filteredTotalAmount: number; approvedTotalAmount: number };
                    }>('/api/admin/deposits');
                    setDeposits(res.deposits);
                    if (res.summary) setDepSummary(res.summary);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                >
                  Đặt lại
                </button>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Phương thức</th>
                      <th className="px-4 py-3">Số tiền</th>
                      <th className="px-4 py-3">Nội dung CK / Chi tiết</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Thời gian</th>
                      <th className="px-4 py-3">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {deposits.map((d) => (
                      <tr key={d.id}>
                        <td className="px-4 py-3 font-mono text-xs text-slate-400">#{d.id}</td>
                        <td className="px-4 py-3 font-bold">{d.username}</td>
                        <td className="px-4 py-3">
                          {d.method === 'bank'
                            ? 'Ngân hàng (VietQR)'
                            : d.method === 'perfect_money'
                            ? 'Perfect Money'
                            : 'Thẻ cào'}
                        </td>
                        <td className="px-4 py-3 font-bold text-blue-600">{formatVnd(d.amount)}</td>
                        <td className="px-4 py-3 font-mono text-xs">{d.detail_plain}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-bold uppercase ${
                              d.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-700'
                                : d.status === 'pending'
                                ? 'bg-amber-100 text-amber-700'
                                : d.status === 'rejected'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {d.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {new Date(d.created_at).toLocaleString('vi-VN')}
                        </td>
                        <td className="px-4 py-3">
                          {(d.status === 'pending' || (d.method === 'bank' && d.status === 'expired')) && (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                title="Duyệt nạp và cộng số dư"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/deposits/${d.id}/decision`, {
                                    method: 'POST',
                                    body: JSON.stringify({ decision: 'approved' }),
                                  });
                                  pushToast('success', 'Đã duyệt nạp và cộng số dư!');
                                  loadTab('deposits');
                                }}
                                className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              {d.status === 'pending' && (
                                <button
                                  type="button"
                                  title="Từ chối"
                                  onClick={async () => {
                                    await apiFetch(`/api/admin/deposits/${d.id}/decision`, {
                                      method: 'POST',
                                      body: JSON.stringify({ decision: 'rejected', adminNote: 'Giao dịch không hợp lệ' }),
                                    });
                                    pushToast('info', 'Đã từ chối yêu cầu nạp.');
                                    loadTab('deposits');
                                  }}
                                  className="p-1.5 rounded-lg bg-red-600 text-white cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                    {deposits.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                          Không tìm thấy giao dịch nạp nào khớp bộ lọc.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. USERS */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="flex gap-2 max-w-md">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm theo username hoặc email..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
                <button
                  type="button"
                  onClick={() => loadTab('users')}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Search className="w-4 h-4" /> Tìm
                </button>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Tài khoản</th>
                      <th className="px-4 py-3">Vai trò</th>
                      <th className="px-4 py-3">Số dư</th>
                      <th className="px-4 py-3">Điều chỉnh số dư (+/-)</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-bold">
                          <button
                            type="button"
                            onClick={() => openUserDetail(u.id)}
                            className="text-left hover:text-blue-600 hover:underline cursor-pointer"
                            title="Bấm để xem thông tin chi tiết người dùng"
                          >
                            {u.username}
                          </button>
                          <div className="text-[11px] font-normal text-slate-400">{u.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                              u.role === 'admin'
                                ? 'bg-violet-100 text-violet-700'
                                : u.role === 'ctv'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold text-blue-600">{formatVnd(u.balance)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              placeholder="+100000 hoặc -50000"
                              value={balanceDelta[u.id] || ''}
                              onChange={(e) => setBalanceDelta({ ...balanceDelta, [u.id]: e.target.value })}
                              className="w-36 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const delta = Number(balanceDelta[u.id]);
                                if (!delta) return;
                                await apiFetch(`/api/admin/users/${u.id}/adjust-balance`, {
                                  method: 'POST',
                                  body: JSON.stringify({ delta, reason: 'Admin chỉnh tay' }),
                                });
                                setBalanceDelta({ ...balanceDelta, [u.id]: '' });
                                pushToast('success', 'Đã cập nhật số dư & ghi log!');
                                loadTab('users');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
                            >
                              Lưu
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/users/${u.id}/toggle-status`, { method: 'POST' });
                              loadTab('users');
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold cursor-pointer ${
                              u.status === 'active'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {u.status === 'active' ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            {u.status}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openUserDetail(u.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> Chi tiết
                            </button>
                            {u.role !== 'admin' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextRole = u.role === 'ctv' ? 'member' : 'ctv';
                                  await apiFetch(`/api/admin/users/${u.id}/role`, {
                                    method: 'POST',
                                    body: JSON.stringify({ role: nextRole }),
                                  });
                                  pushToast('success', `Đã chuyển ${u.username} sang vai trò ${nextRole.toUpperCase()}`);
                                  loadTab('users');
                                }}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                                  u.role === 'ctv'
                                    ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                }`}
                              >
                                {u.role === 'ctv' ? 'Về Member' : 'Cấp CTV'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5B. CTV MANAGEMENT */}
          {tab === 'ctv_manage' && ctvData && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Tổng Cộng tác viên', val: ctvData.summary.totalCtvs, color: 'text-violet-600' },
                  { label: 'Acc CTV đang bán', val: ctvData.summary.totalAvailable, color: 'text-amber-600' },
                  { label: 'Acc CTV đã bán', val: ctvData.summary.totalSold, color: 'text-sky-600' },
                  { label: 'Tổng tiền bán acc CTV', val: formatVnd(ctvData.summary.totalSaleRevenue), color: 'text-blue-600' },
                  { label: 'Tổng tiền thực nhận CTV', val: formatVnd(ctvData.summary.totalPayout), color: 'text-emerald-600' },
                  { label: 'Phí sàn Shop thu (10%)', val: formatVnd(ctvData.summary.totalShopFee), color: 'text-teal-600' },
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

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
                <h3 className="font-nav font-bold text-sm">DOANH SỐ CỘNG TÁC VIÊN THEO THÁNG</h3>
                <div
                  className={`overflow-x-auto transition-opacity duration-150 ${
                    stockLoading ? 'opacity-55 pointer-events-none' : 'opacity-100'
                  }`}
                >
                  <table className="w-full text-xs sm:text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Tháng</th>
                        <th className="px-4 py-2.5">Acc đã bán</th>
                        <th className="px-4 py-2.5">Số tiền bán acc (+10%)</th>
                        <th className="px-4 py-2.5">Số tiền thực nhận CTV</th>
                        <th className="px-4 py-2.5">Phí sàn 10%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ctvData.monthlyStats.map((m) => (
                        <tr key={m.monthKey}>
                          <td className="px-4 py-2.5 font-bold">{m.monthLabel}</td>
                          <td className="px-4 py-2.5">{m.soldCount} acc</td>
                          <td className="px-4 py-2.5 font-bold text-blue-600">{formatVnd(m.saleRevenue)}</td>
                          <td className="px-4 py-2.5 font-bold text-emerald-600">{formatVnd(m.sellerPayout)}</td>
                          <td className="px-4 py-2.5 font-semibold text-teal-600">{formatVnd(m.shopFee)}</td>
                        </tr>
                      ))}
                      {ctvData.monthlyStats.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                            Chưa có dữ liệu bán hàng của Cộng tác viên.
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
                    fetchAdminStock({ page: p });
                    stockSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-nav font-bold text-sm">DANH SÁCH CỘNG TÁC VIÊN ({ctvData.ctvs.length})</h3>
                  <span className="text-xs text-slate-400">
                    Để cấp quyền CTV cho tài khoản mới, vào mục Người dùng → bấm "Cấp CTV"
                  </span>
                </div>
                <div
                  className={`overflow-x-auto transition-opacity duration-150 ${
                    stockLoading ? 'opacity-55 pointer-events-none' : 'opacity-100'
                  }`}
                >
                  <table className="w-full text-xs sm:text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Cộng tác viên</th>
                        <th className="px-4 py-2.5">Đang bán / Đã bán</th>
                        <th className="px-4 py-2.5">Tháng này (Bán / Thực nhận)</th>
                        <th className="px-4 py-2.5">Tổng số tiền bán acc</th>
                        <th className="px-4 py-2.5">Tổng thực nhận CTV</th>
                        <th className="px-4 py-2.5">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ctvData.ctvs.map((c) => (
                        <tr key={c.id}>
                          <td className="px-4 py-2.5 font-bold">
                            <button
                              type="button"
                              onClick={() => openUserDetail(c.id)}
                              className="text-left text-blue-600 hover:underline cursor-pointer"
                            >
                              {c.username}
                            </button>
                            <div className="text-[11px] font-normal text-slate-400">{c.email}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-bold text-amber-600">{c.available_count}</span> /{' '}
                            <span className="font-bold text-emerald-600">{c.sold_count}</span>
                          </td>
                          <td className="px-4 py-2.5 text-xs">
                            <div className="font-bold text-blue-600">Bán: {formatVnd(c.current_month_sale_revenue)}</div>
                            <div className="font-bold text-emerald-600">Nhận: {formatVnd(c.current_month_payout)}</div>
                          </td>
                          <td className="px-4 py-2.5 font-bold text-blue-600">{formatVnd(c.total_sale_revenue)}</td>
                          <td className="px-4 py-2.5 font-extrabold text-emerald-600">{formatVnd(c.total_payout)}</td>
                          <td className="px-4 py-2.5">
                            <button
                              type="button"
                              onClick={() => openUserDetail(c.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> Xem thông tin
                            </button>
                          </td>
                        </tr>
                      ))}
                      {ctvData.ctvs.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                            Chưa có Cộng tác viên nào.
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
                    fetchAdminStock({ page: p });
                    stockSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
                <h3 className="font-nav font-bold text-sm">LỊCH SỬ BÁN ACC CỘNG TÁC VIÊN ({ctvData.recentSales.length})</h3>
                <div
                  className={`overflow-x-auto transition-opacity duration-150 ${
                    stockLoading ? 'opacity-55 pointer-events-none' : 'opacity-100'
                  }`}
                >
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">Mã đơn / Acc</th>
                        <th className="px-3 py-2.5">CTV bán</th>
                        <th className="px-3 py-2.5">Người mua</th>
                        <th className="px-3 py-2.5">Sản phẩm</th>
                        <th className="px-3 py-2.5">Số tiền bán acc</th>
                        <th className="px-3 py-2.5">Phí 10%</th>
                        <th className="px-3 py-2.5">Số tiền thực nhận</th>
                        <th className="px-3 py-2.5">Thời gian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ctvData.recentSales.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2.5 font-bold">
                            {s.order_code}
                            <div className="text-[10px] text-slate-400">#{s.item_code}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => openUserDetail(s.seller_id)}
                              className="font-bold text-emerald-600 hover:underline cursor-pointer"
                            >
                              {s.ctv_username}
                            </button>
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => openUserDetail(s.buyer_id)}
                              className="font-bold text-violet-600 hover:underline cursor-pointer"
                            >
                              {s.buyer_username}
                            </button>
                          </td>
                          <td className="px-3 py-2.5">{s.product_name}</td>
                          <td className="px-3 py-2.5 font-bold text-blue-600">{formatVnd(s.sale_price)}</td>
                          <td className="px-3 py-2.5 text-slate-500">{formatVnd(s.shop_fee)}</td>
                          <td className="px-3 py-2.5 font-extrabold text-emerald-600">{formatVnd(s.seller_payout)}</td>
                          <td className="px-3 py-2.5 text-slate-400">{new Date(s.created_at).toLocaleString('vi-VN')}</td>
                        </tr>
                      ))}
                      {ctvData.recentSales.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-3 py-6 text-center text-slate-400">
                            Chưa có đơn hàng CTV nào.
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
                    fetchAdminStock({ page: p });
                    stockSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              </div>
            </div>
          )}

          {/* 6. ORDERS */}
          {tab === 'orders' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <h3 className="font-nav font-bold mb-3">ĐƠN DỊCH VỤ & VẬT PHẨM</h3>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Mã</th>
                      <th className="px-3 py-2">User</th>
                      <th className="px-3 py-2">Tên</th>
                      <th className="px-3 py-2">Thông tin</th>
                      <th className="px-3 py-2">Trạng thái</th>
                      <th className="px-3 py-2">Cập nhật</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ordersData.serviceOrders.map((o) => (
                      <tr key={`sv-${o.id}`}>
                        <td className="px-3 py-2 font-bold">{o.order_code}</td>
                        <td className="px-3 py-2">{o.username}</td>
                        <td className="px-3 py-2">{o.product_name}</td>
                        <td className="px-3 py-2">{o.target_info}</td>
                        <td className="px-3 py-2 font-bold uppercase">{o.status}</td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/service-orders/${o.id}/status`, {
                                method: 'POST',
                                body: JSON.stringify({ status: 'completed', adminNote: 'Hoàn tất' }),
                              });
                              loadTab('orders');
                            }}
                            className="px-2 py-1 rounded bg-emerald-600 text-white cursor-pointer"
                          >
                            Hoàn tất
                          </button>
                        </td>
                      </tr>
                    ))}
                    {ordersData.itemOrders.map((o) => (
                      <tr key={`it-${o.id}`}>
                        <td className="px-3 py-2 font-bold">{o.order_code}</td>
                        <td className="px-3 py-2">{o.username}</td>
                        <td className="px-3 py-2">
                          {o.product_name} (x{o.quantity})
                        </td>
                        <td className="px-3 py-2">{o.target_info}</td>
                        <td className="px-3 py-2 font-bold uppercase">{o.status}</td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/item-orders/${o.id}/status`, {
                                method: 'POST',
                                body: JSON.stringify({ status: 'completed' }),
                              });
                              loadTab('orders');
                            }}
                            className="px-2 py-1 rounded bg-emerald-600 text-white cursor-pointer"
                          >
                            Hoàn tất
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <h3 className="font-nav font-bold mb-3">ĐƠN TÀI KHOẢN ĐÃ BÁN</h3>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Mã</th>
                      <th className="px-3 py-2">Người mua</th>
                      <th className="px-3 py-2">Sản phẩm</th>
                      <th className="px-3 py-2">Giá</th>
                      <th className="px-3 py-2">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ordersData.accountOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-3 py-2 font-bold">{o.order_code}</td>
                        <td className="px-3 py-2">{o.username}</td>
                        <td className="px-3 py-2">{o.product_name}</td>
                        <td className="px-3 py-2 font-bold text-red-600">{formatVnd(o.price)}</td>
                        <td className="px-3 py-2 text-slate-400">{String(o.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. NEWS (BÀI BÁO CÓ HÌNH ẢNH) */}
          {tab === 'news' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-nav font-bold">
                    {editingNewsId ? `CHỈNH SỬA BÀI VIẾT #${editingNewsId}` : 'ĐĂNG BÀI BÁO TIN TỨC MỚI'}
                  </h3>
                  {editingNewsId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNewsId(null);
                        setNewsForm({ title: '', summary: '', body: '', thumbnail: '/art/news-security.svg' });
                      }}
                      className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      + Tạo bài mới
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  placeholder="Tiêu đề bài viết..."
                  value={newsForm.title}
                  onChange={(e) => setNewsForm({ ...newsForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold"
                />

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-500">Ảnh bìa bài viết (Thumbnail)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="URL ảnh bìa..."
                      value={newsForm.thumbnail}
                      onChange={(e) => setNewsForm({ ...newsForm, thumbnail: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    />
                    <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" /> Tải ảnh bìa
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        disabled={uploadingImg}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await uploadImageFile(f);
                          if (url) setNewsForm((prev) => ({ ...prev, thumbnail: url }));
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  {newsForm.thumbnail && (
                    <img
                      src={newsForm.thumbnail}
                      alt="Thumbnail"
                      className="h-24 w-44 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                    />
                  )}
                </div>

                <input
                  type="text"
                  placeholder="Tóm tắt ngắn hiển thị ở đầu bài báo..."
                  value={newsForm.summary}
                  onChange={(e) => setNewsForm({ ...newsForm, summary: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-500">
                      Nội dung bài báo (hỗ trợ ## Tiêu đề, &gt; Trích dẫn, ![Chú thích](url))
                    </label>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <label className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
                        <ImageIcon className="w-3.5 h-3.5" /> Chèn ảnh từ máy
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          disabled={uploadingImg}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await uploadImageFile(f);
                            if (url) {
                              setNewsForm((prev) => ({
                                ...prev,
                                body: `${prev.body ? prev.body.trimEnd() + '\n\n' : ''}![Ảnh minh họa](${url})\n`,
                              }));
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setNewsForm((prev) => ({
                            ...prev,
                            body: `${prev.body ? prev.body.trimEnd() + '\n\n' : ''}## Tiêu đề mục mới\n`,
                          }))
                        }
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                      >
                        + Tiêu đề
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setNewsForm((prev) => ({
                            ...prev,
                            body: `${prev.body ? prev.body.trimEnd() + '\n\n' : ''}> Lưu ý quan trọng...\n`,
                          }))
                        }
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                      >
                        + Trích dẫn
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={8}
                    placeholder="Viết nội dung bài báo tại đây..."
                    value={newsForm.body}
                    onChange={(e) => setNewsForm({ ...newsForm, body: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={async () => {
                    if (editingNewsId) {
                      await apiFetch(`/api/admin/news/${editingNewsId}`, {
                        method: 'PUT',
                        body: JSON.stringify(newsForm),
                      });
                      pushToast('success', 'Đã cập nhật bài viết!');
                    } else {
                      await apiFetch('/api/admin/news', { method: 'POST', body: JSON.stringify(newsForm) });
                      pushToast('success', 'Đã đăng bài viết!');
                    }
                    setEditingNewsId(null);
                    setNewsForm({ title: '', summary: '', body: '', thumbnail: '/art/news-security.svg' });
                    loadTab('news');
                  }}
                  className="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {uploadingImg ? 'ĐANG TẢI ẢNH...' : editingNewsId ? 'LƯU CẬP NHẬT BÀI VIẾT' : 'ĐĂNG BÀI VIẾT'}
                </button>
              </div>

              <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <h3 className="font-nav font-bold">DANH SÁCH BÀI VIẾT ({articles.length})</h3>
                {articles.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={a.thumbnail || '/art/news-security.svg'}
                        alt={a.title}
                        className="w-12 h-9 object-cover rounded border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                      <span className="font-bold line-clamp-2">{a.title}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNewsId(a.id);
                          setNewsForm({
                            title: a.title,
                            summary: a.summary || '',
                            body: a.body,
                            thumbnail: a.thumbnail || '/art/news-security.svg',
                          });
                        }}
                        className="px-2 py-1 rounded bg-blue-100 text-blue-700 font-bold cursor-pointer"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/news/${a.id}`, { method: 'DELETE' });
                          loadTab('news');
                        }}
                        className="px-2 py-1 rounded bg-red-100 text-red-600 font-bold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. SETTINGS & BANNER / MỤC TRANG CHỦ */}
          {tab === 'settings' && (
            <div className="space-y-6">
              {/* Banner & Tất cả ảnh các mục (LOG, REG, Túi mù...) */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                  <h3 className="font-nav font-bold text-lg">CHỈNH SỬA ẢNH BANNER & CÁC MỤC TRANG CHỦ</h3>
                  <p className="text-xs text-slate-400">
                    Upload ảnh/GIF mới hoặc dán URL trực tiếp cho Banner chính, 4 phân khúc Acc LOG, Acc REG, Túi mù và các danh mục khác.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {[
                    { key: 'banner_image', label: 'Ảnh Banner chính trang chủ' },
                    { key: 'log_tier_image_duoi_1tr', label: 'Ảnh/GIF mục ACC LOG DƯỚI 1TR' },
                    { key: 'log_tier_image_1tr_3tr', label: 'Ảnh/GIF mục ACC LOG 1TR - 3TR' },
                    { key: 'log_tier_image_3tr_5tr', label: 'Ảnh/GIF mục ACC LOG 3TR - 5TR' },
                    { key: 'log_tier_image_tren_5tr', label: 'Ảnh/GIF mục ACC LOG TRÊN 5TR' },
                  ].map((field) => {
                    const staged =
                      field.key === 'banner_image' ? pendingBannerFile : pendingSettingFiles[field.key];
                    const previewSrc = staged?.previewUrl || shopSettings[field.key];
                    return (
                      <div key={field.key} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                        <label className="block font-bold">{field.label}</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={staged ? staged.file.name : shopSettings[field.key] || ''}
                            readOnly={Boolean(staged)}
                            onChange={(e) => setShopSettings({ ...shopSettings, [field.key]: e.target.value })}
                            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center gap-1 cursor-pointer shrink-0">
                            <Upload className="w-3.5 h-3.5" /> Chọn ảnh
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="hidden"
                              disabled={uploadingImg}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const previewUrl = URL.createObjectURL(file);
                                if (field.key === 'banner_image') {
                                  if (pendingBannerFile) URL.revokeObjectURL(pendingBannerFile.previewUrl);
                                  setPendingBannerFile({
                                    file,
                                    previewUrl,
                                    previousUrl: shopSettings.banner_image || '',
                                  });
                                } else {
                                  setPendingSettingFiles((prev) => {
                                    if (prev[field.key]) URL.revokeObjectURL(prev[field.key].previewUrl);
                                    return { ...prev, [field.key]: { file, previewUrl } };
                                  });
                                }
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {staged && (
                            <button
                              type="button"
                              onClick={() => {
                                URL.revokeObjectURL(staged.previewUrl);
                                if (field.key === 'banner_image') {
                                  setPendingBannerFile(null);
                                } else {
                                  setPendingSettingFiles((prev) => {
                                    const next = { ...prev };
                                    delete next[field.key];
                                    return next;
                                  });
                                }
                              }}
                              className="px-2.5 py-2 rounded-xl bg-red-100 text-red-700 font-bold cursor-pointer shrink-0"
                            >
                              Xóa
                            </button>
                          )}
                        </div>
                        {previewSrc && (
                          <img
                            src={previewSrc}
                            alt={field.label}
                            className="h-24 w-44 object-contain rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950"
                          />
                        )}
                      </div>
                    );
                  })}

                  {/* Product Category Cards: REG, Túi Mù, Dịch vụ... */}
                  {products
                    .filter((p) => p.slug !== 'acc-lien-quan-log')
                    .map((p) => {
                      const staged = pendingProductImgFiles[p.id];
                      const currentUrl = productImgDrafts[p.id] ?? p.image;
                      const previewSrc = staged?.previewUrl || currentUrl;
                      return (
                        <div key={`prod-img-${p.id}`} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                          <label className="block font-bold">
                            Ảnh mục: <span className="text-blue-600 dark:text-blue-400">{p.name}</span>
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={staged ? staged.file.name : currentUrl}
                              readOnly={Boolean(staged)}
                              onChange={(e) => setProductImgDrafts({ ...productImgDrafts, [p.id]: e.target.value })}
                              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center gap-1 cursor-pointer shrink-0">
                              <Upload className="w-3.5 h-3.5" /> Chọn ảnh
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/gif"
                                className="hidden"
                                disabled={uploadingImg}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  const previewUrl = URL.createObjectURL(file);
                                  setPendingProductImgFiles((prev) => {
                                    if (prev[p.id]) URL.revokeObjectURL(prev[p.id].previewUrl);
                                    return { ...prev, [p.id]: { file, previewUrl } };
                                  });
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {staged && (
                              <button
                                type="button"
                                onClick={() => {
                                  URL.revokeObjectURL(staged.previewUrl);
                                  setPendingProductImgFiles((prev) => {
                                    const next = { ...prev };
                                    delete next[p.id];
                                    return next;
                                  });
                                }}
                                className="px-2.5 py-2 rounded-xl bg-red-100 text-red-700 font-bold cursor-pointer shrink-0"
                              >
                                Xóa
                              </button>
                            )}
                          </div>
                          {previewSrc && (
                            <img
                              src={previewSrc}
                              alt={p.name}
                              className="h-24 w-44 object-contain rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950"
                            />
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Thông tin nhận diện, Zalo & Ngân hàng */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 space-y-4">
                <h3 className="font-nav font-bold text-lg">CÀI ĐẶT NHẬN DIỆN, ZALO & NGÂN HÀNG</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {[
                    { key: 'shop_name', label: 'Tên Shop' },
                    { key: 'logo_text', label: 'Chữ Logo' },
                    { key: 'shop_tagline', label: 'Khẩu hiệu Footer' },
                    { key: 'zalo_number', label: 'Hotline / Số Zalo hỗ trợ' },
                    { key: 'zalo_link', label: 'Link Zalo (nút Liên hệ trả góp)' },
                    { key: 'facebook_link', label: 'Link Facebook' },
                    { key: 'community_link', label: 'Link Box săn acc đẹp' },
                    { key: 'change_pass_guide_link', label: 'Link Đổi mật khẩu acc' },
                    { key: 'collage_link', label: 'Link Ghép ảnh 50 đ' },
                    { key: 'installment_notify_email', label: 'Email dự phòng nhắc hạn góp (khi tài khoản chưa có email)' },
                    { key: 'support_hours', label: 'Giờ hỗ trợ' },
                    { key: 'bank_name', label: 'Tên Ngân hàng nhận tiền' },
                    { key: 'bank_bin', label: 'Mã BIN VietQR (MB Bank: 970422, VIB: 970441)' },
                    { key: 'bank_account_no', label: 'Số tài khoản Ngân hàng' },
                    { key: 'bank_account_name', label: 'Tên chủ tài khoản (không dấu)' },
                    { key: 'bank_webhook_token', label: 'Token Webhook SePay/Casso (API Key)' },
                    { key: 'min_deposit_vnd', label: 'Nạp tối thiểu (VNĐ)' },
                    { key: 'marquee_announce', label: 'Chữ chạy Thông Báo' },
                    { key: 'popup_content', label: 'Nội dung Popup trang chủ' },
                  ].map((field) => (
                    <div key={field.key} className="space-y-1.5">
                      <label className="block font-bold">{field.label}</label>
                      <input
                        type="text"
                        value={shopSettings[field.key] || ''}
                        onChange={(e) => setShopSettings({ ...shopSettings, [field.key]: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      />
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={async () => {
                    const updatedSettings = { ...shopSettings };
                    if (pendingBannerFile) {
                      const uploadedUrl = await uploadImageFile(pendingBannerFile.file);
                      if (!uploadedUrl) return;
                      updatedSettings.banner_image = uploadedUrl;
                      URL.revokeObjectURL(pendingBannerFile.previewUrl);
                      setPendingBannerFile(null);
                    }
                    for (const [k, entry] of Object.entries(pendingSettingFiles)) {
                      const uploadedUrl = await uploadImageFile(entry.file);
                      if (!uploadedUrl) return;
                      updatedSettings[k] = uploadedUrl;
                      URL.revokeObjectURL(entry.previewUrl);
                    }
                    setPendingSettingFiles({});
                    setShopSettings(updatedSettings);
                    await apiFetch('/api/admin/settings', {
                      method: 'PUT',
                      body: JSON.stringify({ settings: updatedSettings }),
                    });

                    // Save any updated product category images (REG, Túi Mù, etc.)
                    for (const p of products) {
                      if (p.slug === 'acc-lien-quan-log') continue;
                      const stagedProd = pendingProductImgFiles[p.id];
                      let nextUrl = (productImgDrafts[p.id] ?? p.image).trim();
                      if (stagedProd) {
                        const uploadedUrl = await uploadImageFile(stagedProd.file);
                        if (!uploadedUrl) return;
                        nextUrl = uploadedUrl;
                        URL.revokeObjectURL(stagedProd.previewUrl);
                      }
                      if (nextUrl && nextUrl !== p.image) {
                        await apiFetch(`/api/admin/products/${p.id}/image`, {
                          method: 'PATCH',
                          body: JSON.stringify({ image: nextUrl }),
                        });
                      }
                    }
                    setPendingProductImgFiles({});
                    await loadTab('settings');
                    await refreshSettings();
                    pushToast('success', 'Đã lưu toàn bộ ảnh banner, danh mục và cấu hình shop!');
                  }}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-sm cursor-pointer disabled:opacity-60"
                >
                  {uploadingImg ? 'ĐANG ĐẨY ẢNH...' : 'LƯU TẤT CẢ CÀI ĐẶT'}
                </button>
              </div>
            </div>
          )}

          {/* 9. AFFILIATE & REWARDS */}
          {tab === 'affiliate' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
                <label className="text-xs font-bold">Tỉ lệ hoa hồng (%):</label>
                <input
                  type="number"
                  value={affData.affiliateRate}
                  onChange={(e) => setAffData({ ...affData, affiliateRate: e.target.value })}
                  className="w-24 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/admin/settings', {
                      method: 'PUT',
                      body: JSON.stringify({ settings: { affiliate_rate_percent: affData.affiliateRate } }),
                    });
                    pushToast('success', 'Đã cập nhật % hoa hồng!');
                  }}
                  className="px-4 py-1.5 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer"
                >
                  Lưu tỉ lệ
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="font-nav font-bold">DUYỆT RÚT THƯỞNG</h3>
                  {affData.rewards.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold">
                          {r.username} — {r.reward_name}
                        </div>
                        <div className="text-slate-400">{r.target_info}</div>
                      </div>
                      {r.status === 'pending' ? (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/rewards/${r.id}/decision`, {
                                method: 'POST',
                                body: JSON.stringify({ decision: 'approved' }),
                              });
                              loadTab('affiliate');
                            }}
                            className="px-2 py-1 rounded bg-emerald-600 text-white cursor-pointer"
                          >
                            Duyệt
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/rewards/${r.id}/decision`, {
                                method: 'POST',
                                body: JSON.stringify({ decision: 'rejected' }),
                              });
                              loadTab('affiliate');
                            }}
                            className="px-2 py-1 rounded bg-red-600 text-white cursor-pointer"
                          >
                            Từ chối
                          </button>
                        </div>
                      ) : (
                        <span className="font-bold uppercase">{r.status}</span>
                      )}
                    </div>
                  ))}
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="font-nav font-bold">DUYỆT RÚT HOA HỒNG</h3>
                  {affData.payouts.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold">
                          {p.username} — {formatVnd(p.amount)}
                        </div>
                        <div className="text-slate-400">{p.receive_info}</div>
                      </div>
                      {p.status === 'pending' ? (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/affiliate-payouts/${p.id}/decision`, {
                                method: 'POST',
                                body: JSON.stringify({ decision: 'approved' }),
                              });
                              loadTab('affiliate');
                            }}
                            className="px-2 py-1 rounded bg-emerald-600 text-white cursor-pointer"
                          >
                            Duyệt
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/affiliate-payouts/${p.id}/decision`, {
                                method: 'POST',
                                body: JSON.stringify({ decision: 'rejected' }),
                              });
                              loadTab('affiliate');
                            }}
                            className="px-2 py-1 rounded bg-red-600 text-white cursor-pointer"
                          >
                            Từ chối
                          </button>
                        </div>
                      ) : (
                        <span className="font-bold uppercase">{p.status}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 10. AUDIT LOGS */}
          {tab === 'logs' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3">Admin</th>
                    <th className="px-4 py-3">Hành động</th>
                    <th className="px-4 py-3">Đối tượng</th>
                    <th className="px-4 py-3">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 text-slate-400">{String(l.created_at)}</td>
                      <td className="px-4 py-2.5 font-bold">{l.admin_username}</td>
                      <td className="px-4 py-2.5 font-semibold text-blue-600">{l.action}</td>
                      <td className="px-4 py-2.5">{l.target}</td>
                      <td className="px-4 py-2.5">{l.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 11. INSTALLMENTS */}
          {tab === 'installments' && <InstallmentsPanel role="admin" pushToast={pushToast} />}
          </div>
        </main>
      </div>

      {/* Admin Change Password Modal */}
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
                pushToast('success', 'Đổi mật khẩu Admin thành công!');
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
                <KeyRound className="w-4 h-4 text-amber-500" /> ĐỔI MẬT KHẨU ADMIN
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
                className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold cursor-pointer disabled:opacity-60"
              >
                {pwSaving ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin User Detail Modal */}
      {userDetail && (
        <div
          className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4"
          onClick={() => setUserDetail(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-5 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-nav font-bold text-base">
                  THÔNG TIN NGƯỜI DÙNG: {userDetail.user.username} (#{userDetail.user.id})
                </h3>
                <p className="text-slate-400">
                  {userDetail.user.email || 'Chưa có email'} • Tạo ngày{' '}
                  {new Date(userDetail.user.created_at).toLocaleString('vi-VN')}
                </p>
              </div>
              <button type="button" onClick={() => setUserDetail(null)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-400">Vai trò</div>
                <div className="font-extrabold uppercase text-sm mt-0.5">{userDetail.user.role}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-400">Số dư hiện tại</div>
                <div className="font-extrabold text-blue-600 text-sm mt-0.5">{formatVnd(userDetail.user.balance)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-400">Hoa hồng TTLK</div>
                <div className="font-extrabold text-emerald-600 text-sm mt-0.5">
                  {formatVnd(userDetail.user.commission_balance)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-400">Mã giới thiệu / Trạng thái</div>
                <div className="font-bold mt-0.5">
                  {userDetail.user.ref_code} • <span className="uppercase">{userDetail.user.status}</span>
                </div>
              </div>
            </div>

            {userDetail.user.role !== 'admin' && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                <div>
                  <div className="font-bold text-emerald-800 dark:text-emerald-300">Phân quyền tài khoản</div>
                  <div className="text-[11px] text-slate-500">
                    Chuyển đổi giữa Thành viên mua hàng và Cộng tác viên đăng acc (LOG/REG)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const nextRole = userDetail.user.role === 'ctv' ? 'member' : 'ctv';
                    await apiFetch(`/api/admin/users/${userDetail.user.id}/role`, {
                      method: 'POST',
                      body: JSON.stringify({ role: nextRole }),
                    });
                    pushToast('success', `Đã đổi vai trò thành ${nextRole.toUpperCase()}`);
                    await openUserDetail(userDetail.user.id);
                    if (tab === 'users' || tab === 'ctv_manage') loadTab(tab);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  {userDetail.user.role === 'ctv' ? 'Hạ về Thành viên' : 'Nâng lên Cộng tác viên'}
                </button>
              </div>
            )}

            {(userDetail.user.role === 'ctv' ||
              userDetail.ctvStats.availableCount > 0 ||
              userDetail.ctvStats.soldCount > 0) && (
              <div className="space-y-2 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <h4 className="font-nav font-bold text-sm text-emerald-600">DOANH SỐ CỘNG TÁC VIÊN</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <div className="text-slate-400">Acc đang bán</div>
                    <div className="font-extrabold text-amber-600">{userDetail.ctvStats.availableCount}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Acc đã bán</div>
                    <div className="font-extrabold text-sky-600">{userDetail.ctvStats.soldCount}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Số tiền bán acc</div>
                    <div className="font-extrabold text-blue-600">
                      {formatVnd(userDetail.ctvStats.totalSaleRevenue)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Số tiền thực nhận</div>
                    <div className="font-extrabold text-emerald-600">
                      {formatVnd(userDetail.ctvStats.totalPayout)}
                    </div>
                  </div>
                </div>
                {userDetail.ctvStats.recentSales.length > 0 && (
                  <div className="overflow-x-auto pt-2">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
                        <tr>
                          <th className="px-2 py-1.5">Đơn</th>
                          <th className="px-2 py-1.5">Sản phẩm</th>
                          <th className="px-2 py-1.5">Người mua</th>
                          <th className="px-2 py-1.5">Bán</th>
                          <th className="px-2 py-1.5">Thực nhận</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {userDetail.ctvStats.recentSales.slice(0, 8).map((s) => (
                          <tr key={s.id}>
                            <td className="px-2 py-1.5 font-bold">{s.order_code}</td>
                            <td className="px-2 py-1.5">{s.product_name}</td>
                            <td className="px-2 py-1.5 font-bold text-violet-600">{s.buyer_username}</td>
                            <td className="px-2 py-1.5 font-bold text-blue-600">{formatVnd(s.sale_price)}</td>
                            <td className="px-2 py-1.5 font-bold text-emerald-600">{formatVnd(s.seller_payout)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="font-nav font-bold text-sm">ĐƠN ĐÃ MUA GẦN ĐÂY ({userDetail.orders.length})</h4>
                <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                  {userDetail.orders.map((o) => (
                    <div key={o.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold">
                          {o.order_code} • {o.product_name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(o.created_at).toLocaleString('vi-VN')}
                        </div>
                      </div>
                      <span className="font-bold text-blue-600 shrink-0">{formatVnd(o.price)}</span>
                    </div>
                  ))}
                  {userDetail.orders.length === 0 && (
                    <div className="p-4 text-center text-slate-400">Chưa có đơn mua.</div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-nav font-bold text-sm">LỊCH SỬ NẠP GẦN ĐÂY ({userDetail.deposits.length})</h4>
                <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                  {userDetail.deposits.map((d) => (
                    <div key={d.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold">
                          #{d.id} • {d.transfer_code || d.method} ({d.status})
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(d.created_at).toLocaleString('vi-VN')}
                        </div>
                      </div>
                      <span className="font-bold text-emerald-600 shrink-0">{formatVnd(d.amount)}</span>
                    </div>
                  ))}
                  {userDetail.deposits.length === 0 && (
                    <div className="p-4 text-center text-slate-400">Chưa có lịch sử nạp.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
