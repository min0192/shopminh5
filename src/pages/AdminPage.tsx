import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Phone,
  Eye,
  ExternalLink,
} from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';

type AdminTab =
  | 'overview'
  | 'catalog'
  | 'stock'
  | 'deposits'
  | 'users'
  | 'orders'
  | 'news'
  | 'settings'
  | 'phones'
  | 'affiliate'
  | 'logs';

const TABS: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Tổng quan', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'catalog', label: 'Nhóm & Sản phẩm', icon: <FolderKanban className="w-4 h-4" /> },
  { id: 'stock', label: 'Kho tài khoản', icon: <Database className="w-4 h-4" /> },
  { id: 'deposits', label: 'Tổng lịch sử nạp', icon: <Wallet className="w-4 h-4" /> },
  { id: 'phones', label: 'SĐT Bảo mật Garena', icon: <Phone className="w-4 h-4" /> },
  { id: 'users', label: 'Người dùng', icon: <Users className="w-4 h-4" /> },
  { id: 'orders', label: 'Đơn hàng', icon: <ShoppingBag className="w-4 h-4" /> },
  { id: 'news', label: 'Tin tức', icon: <Newspaper className="w-4 h-4" /> },
  { id: 'settings', label: 'Cài đặt Shop', icon: <SettingsIcon className="w-4 h-4" /> },
  { id: 'affiliate', label: 'TTLK & Rút thưởng', icon: <Award className="w-4 h-4" /> },
  { id: 'logs', label: 'Nhật ký Admin', icon: <ScrollText className="w-4 h-4" /> },
];

export const AdminPage: React.FC = () => {
  const { user, refreshAuth, pushToast, refreshSettings, themeConfig, updateThemeConfig, logout } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Admin Login Form (for direct /admin access when unauthenticated)
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginErr, setLoginErr] = useState('');

  // Overview state
  const [overview, setOverview] = useState<{
    totalRevenue: number;
    totalApprovedDeposits?: number;
    currentMonthRevenue?: number;
    currentMonthDeposits?: number;
    monthlyStats?: Array<{
      monthKey: string;
      monthLabel: string;
      orderRevenue: number;
      orderCount: number;
      depositTotal: number;
      depositCount: number;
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
  const [stockItems, setStockItems] = useState<
    Array<{
      id: number;
      item_code: string;
      product_name?: string;
      account_type: 'reg' | 'log' | 'tui_mu';
      label: string;
      rank_info: string;
      price: number;
      preview_image: string;
      note: string;
      status: string;
      data_plain: string;
      created_at: string;
    }>
  >([]);
  const [singleAcc, setSingleAcc] = useState({
    credentials: '',
    previewImage: '/art/demo-acc.jpg',
    accountType: 'log' as 'reg' | 'log' | 'tui_mu',
    price: 500000,
    note: 'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    rankInfo: 'Cao Thủ',
    skinsCount: 150,
    championsCount: 110,
  });
  const [bulkLines, setBulkLines] = useState('');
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

  // Garena Security Phones state
  const [garenaPhones, setGarenaPhones] = useState<
    Array<{
      id: number;
      phone: string;
      note: string;
      usedCount: number;
      remainingSlots: number;
      statusTag: 'empty' | 'partial' | 'full';
      accounts: Array<{ id: number; garena_username: string; stock_code: string; note: string; created_at: string }>;
    }>
  >([]);
  const [phoneSummary, setPhoneSummary] = useState({
    totalPhones: 0,
    totalAccounts: 0,
    availablePhones: 0,
    emptyPhones: 0,
    fullPhones: 0,
  });
  const [phoneSearch, setPhoneSearch] = useState('');
  const [phoneStatusFilter, setPhoneStatusFilter] = useState('');
  const [newPhonesText, setNewPhonesText] = useState('');
  const [newPhonesNote, setNewPhonesNote] = useState('');
  const [bulkCheckText, setBulkCheckText] = useState('');
  const [bulkCheckResult, setBulkCheckResult] = useState<{
    results: Array<{
      phone: string;
      inDb: boolean;
      phoneId: number | null;
      usedCount: number;
      remainingSlots: number;
      statusTag: 'empty' | 'partial' | 'full';
      accounts: Array<{ id: number; garena_username: string; stock_code: string; note: string }>;
    }>;
    summary: { checkedCount: number; emptyCount: number; partialCount: number; fullCount: number };
  } | null>(null);
  const [viewingPhoneId, setViewingPhoneId] = useState<number | null>(null);
  const [bindAccForm, setBindAccForm] = useState({ garena_username: '', stock_code: '', note: '' });
  const [checkedPhoneInfo, setCheckedPhoneInfo] = useState<{
    phone: string;
    usedCount: number;
    remainingSlots: number;
    accounts: Array<{ garena_username: string }>;
  } | null>(null);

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
      pushToast('success', `Đã tải ảnh lên${res.provider ? ` (${res.provider})` : ''}!`);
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
          const pid = selectedProdId;
          const s = await apiFetch<{ items: typeof stockItems }>(`/api/admin/stock/${pid}`);
          setStockItems(s.items);
          if (!selectedProdId && res.products[0]) {
            setSelectedProdId(res.products[0].id);
          }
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
      } else if (currentTab === 'phones') {
        const q = new URLSearchParams();
        if (phoneSearch.trim()) q.set('q', phoneSearch.trim());
        if (phoneStatusFilter) q.set('status', phoneStatusFilter);
        const res = await apiFetch<{
          phones: typeof garenaPhones;
          summary: typeof phoneSummary;
        }>(`/api/admin/garena-phones?${q.toString()}`);
        setGarenaPhones(res.phones);
        setPhoneSummary(res.summary);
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

  // Dedicated Admin Login Screen if not logged in
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 font-body">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-5 text-white">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shadow-lg">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold font-nav uppercase">CỔNG QUẢN TRỊ ADMIN</h1>
              <p className="text-xs text-slate-400">Giao diện quản trị độc lập • Phân quyền vai trò</p>
            </div>
          </div>

          {loginErr && (
            <div className="p-3 rounded-xl bg-red-950/70 border border-red-700 text-red-300 text-xs font-semibold">
              {loginErr}
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setLoginErr('');
              try {
                const res = await apiFetch<{ user: { role: string } }>('/api/auth/login', {
                  method: 'POST',
                  body: JSON.stringify({ username: loginUser, password: loginPass }),
                });
                await refreshAuth();
                if (res.user.role !== 'admin') {
                  navigate('/home', { replace: true });
                }
              } catch (err) {
                setLoginErr(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
              }
            }}
            className="space-y-3.5"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Tài khoản Admin</label>
              <input
                type="text"
                required
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Mật khẩu</label>
              <input
                type="password"
                required
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 font-bold text-sm shadow-lg hover:brightness-110 cursor-pointer"
            >
              ĐĂNG NHẬP QUẢN TRỊ
            </button>
          </form>

          <div className="flex items-center justify-end pt-2 border-t border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => navigate('/home')}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              ← Về trang bán hàng
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Role Guard: Non-admin cannot access /admin
  if (user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4 font-body">
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-8 text-center space-y-4 border border-red-300 max-w-md w-full shadow-xl">
          <h2 className="text-xl font-bold text-red-600">403 — KHÔNG CÓ QUYỀN TRUY CẬP</h2>
          <p className="text-sm text-slate-500">
            Tài khoản <strong>{user.username}</strong> thuộc quyền Khách hàng, chỉ Quản trị viên mới được truy cập trang Admin.
          </p>
          <button
            type="button"
            onClick={() => navigate('/home', { replace: true })}
            className="px-6 py-2.5 rounded-xl bg-[var(--primary-color)] text-white font-bold text-sm cursor-pointer"
          >
            Quay về Trang Chủ Shop
          </button>
        </div>
      </div>
    );
  }

  const displayedStock = stockFilterType
    ? stockItems.filter((s) => s.account_type === stockFilterType)
    : stockItems;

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

        <div className="p-3 border-t border-slate-800 space-y-2">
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
          {/* 1. OVERVIEW */}
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Doanh thu tháng này', val: formatVnd(overview.currentMonthRevenue || 0), color: 'text-emerald-600' },
                  { label: 'Tiền nạp tháng này', val: formatVnd(overview.currentMonthDeposits || 0), color: 'text-sky-600' },
                  { label: 'Tổng doanh thu bán', val: formatVnd(overview.totalRevenue), color: 'text-teal-600' },
                  { label: 'Tổng đơn hàng', val: overview.totalOrders, color: 'text-blue-600' },
                  { label: 'Thành viên', val: overview.totalUsers, color: 'text-violet-600' },
                  { label: 'Acc còn trong kho', val: overview.availableStock, color: 'text-rose-600' },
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
                    <input
                      type="number"
                      placeholder="Giá mặc định"
                      value={newProd.price}
                      onChange={(e) => setNewProd({ ...newProd, price: Number(e.target.value) })}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <select
                      value={newProd.type}
                      onChange={(e) => setNewProd({ ...newProd, type: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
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
                        body: JSON.stringify(newProd),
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
                      <th className="px-4 py-3">Giá</th>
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
                        <td className="px-4 py-3 font-bold text-blue-600">{formatVnd(p.price)}</td>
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
                        onChange={(e) => setSelectedProdId(Number(e.target.value))}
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
                        value={singleAcc.price}
                        onChange={(e) => setSingleAcc({ ...singleAcc, price: Number(e.target.value) })}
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
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingImg}
                    onClick={async () => {
                      const pid = selectedProdId || products[0]?.id;
                      if (!pid) return;
                      let finalImg = singleAcc.previewImage;
                      if (pendingAccFile) {
                        const uploadedUrl = await uploadImageFile(pendingAccFile.file);
                        if (!uploadedUrl) return;
                        finalImg = uploadedUrl;
                        URL.revokeObjectURL(pendingAccFile.previewUrl);
                        setPendingAccFile(null);
                      }
                      await apiFetch('/api/admin/stock/create', {
                        method: 'POST',
                        body: JSON.stringify({ productId: pid, ...singleAcc, previewImage: finalImg }),
                      });
                      setSingleAcc({ ...singleAcc, credentials: '', previewImage: finalImg });
                      pushToast('success', 'Đã thêm tài khoản vào kho!');
                      loadTab('stock');
                    }}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                  >
                    {uploadingImg ? 'ĐANG ĐẨY ẢNH LÊN CLOUDINARY...' : '+ LƯU TÀI KHOẢN VÀO KHO'}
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
                    disabled={uploadingImg}
                    onClick={async () => {
                      const pid = selectedProdId || products[0]?.id;
                      let finalImg = singleAcc.previewImage;
                      if (pendingAccFile) {
                        const uploadedUrl = await uploadImageFile(pendingAccFile.file);
                        if (!uploadedUrl) return;
                        finalImg = uploadedUrl;
                        URL.revokeObjectURL(pendingAccFile.previewUrl);
                        setPendingAccFile(null);
                        setSingleAcc((prev) => ({ ...prev, previewImage: finalImg }));
                      }
                      const res = await apiFetch<{ count: number }>('/api/admin/stock/bulk', {
                        method: 'POST',
                        body: JSON.stringify({
                          productId: pid,
                          lines: bulkLines,
                          accountType: singleAcc.accountType,
                          price: singleAcc.price,
                          previewImage: finalImg,
                          note: singleAcc.note,
                        }),
                      });
                      setBulkLines('');
                      pushToast('success', `Đã nhập ${res.count} tài khoản vào kho!`);
                      loadTab('stock');
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                  >
                    {uploadingImg ? 'ĐANG ĐẨY ẢNH LÊN CLOUDINARY...' : 'NHẬP HÀNG LOẠT VÀO POSTGRESQL'}
                  </button>
                </div>
              </div>

              {/* Filter & List Stock */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold">Lọc theo loại:</span>
                    {[
                      { id: '', label: 'Tất cả' },
                      { id: 'reg', label: 'REG' },
                      { id: 'log', label: 'LOG' },
                      { id: 'tui_mu', label: 'TÚI MÙ' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStockFilterType(opt.id)}
                        className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                          stockFilterType === opt.id
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setSelectedProdId(0);
                      const s = await apiFetch<{ items: typeof stockItems }>('/api/admin/stock/0');
                      setStockItems(s.items);
                    }}
                    className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Xem toàn bộ kho ({stockItems.length})
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">Ảnh / Mã</th>
                        <th className="px-3 py-2.5">Tài khoản|Mật khẩu</th>
                        <th className="px-3 py-2.5">Loại</th>
                        <th className="px-3 py-2.5">Giá</th>
                        <th className="px-3 py-2.5">Ghi chú</th>
                        <th className="px-3 py-2.5">Trạng thái</th>
                        <th className="px-3 py-2.5">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedStock.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2.5 flex items-center gap-2">
                            <img
                              src={s.preview_image || '/art/demo-acc.jpg'}
                              alt={s.item_code}
                              className="w-12 h-8 rounded object-cover border border-slate-300"
                            />
                            <div>
                              <div className="font-bold">#{s.item_code}</div>
                              <div className="text-[10px] text-slate-400 line-clamp-1">{s.product_name}</div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-emerald-700 dark:text-emerald-300">
                            {s.data_plain}
                          </td>
                          <td className="px-3 py-2.5 uppercase font-bold">{s.account_type}</td>
                          <td className="px-3 py-2.5 font-bold text-blue-600">{formatVnd(s.price)}</td>
                          <td className="px-3 py-2.5 max-w-[200px] truncate" title={s.note}>
                            {s.note}
                          </td>
                          <td className="px-3 py-2.5">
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
                          <td className="px-3 py-2.5">
                            {s.status === 'available' && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingStock({
                                      id: s.id,
                                      credentials: s.data_plain,
                                      previewImage: s.preview_image,
                                      accountType: s.account_type,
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
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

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
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-bold">
                          {u.username}
                          <div className="text-[11px] font-normal text-slate-400">{u.email}</div>
                        </td>
                        <td className="px-4 py-3 uppercase text-xs font-bold">{u.role}</td>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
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

          {/* 11. GARENA SECURITY PHONES (MAX 3 ACCOUNTS / PHONE) */}
          {tab === 'phones' && (
            <div className="space-y-6">
              {/* Dashboard KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="text-xs text-slate-500">Tổng số điện thoại</div>
                  <div className="text-2xl font-extrabold text-slate-800 dark:text-white mt-1">
                    {phoneSummary.totalPhones}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="text-xs text-slate-500">Tổng tài khoản Garena đã gắn</div>
                  <div className="text-2xl font-extrabold text-blue-600 mt-1">
                    {phoneSummary.totalAccounts}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="text-xs text-slate-500">Số điện thoại còn trống (&lt; 3/3)</div>
                  <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {phoneSummary.availablePhones}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="text-xs text-slate-500">Số điện thoại đã đủ 3/3 tài khoản</div>
                  <div className="text-2xl font-extrabold text-red-600 mt-1">
                    {phoneSummary.fullPhones}
                  </div>
                </div>
              </div>

              {/* Add Phones + Bulk Check */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-nav font-bold text-sm uppercase text-blue-600">
                    + THÊM SỐ ĐIỆN THOẠI VÀO HỆ THỐNG
                  </h3>
                  <textarea
                    rows={3}
                    value={newPhonesText}
                    onChange={(e) => setNewPhonesText(e.target.value)}
                    placeholder={'Nhập 1 hoặc nhiều SĐT (mỗi dòng 1 số):\n0901234567\n0912345678'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newPhonesNote}
                      onChange={(e) => setNewPhonesNote(e.target.value)}
                      placeholder="Ghi chú chung (ví dụ: Sim Viettel chính chủ)..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiFetch<{ added: number; skipped: number }>('/api/admin/garena-phones', {
                          method: 'POST',
                          body: JSON.stringify({ phonesText: newPhonesText, note: newPhonesNote }),
                        });
                        setNewPhonesText('');
                        setNewPhonesNote('');
                        pushToast('success', `Đã thêm ${res.added} SĐT (bỏ qua ${res.skipped} số trùng).`);
                        loadTab('phones');
                      }}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer shrink-0"
                    >
                      + Lưu SĐT
                    </button>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-nav font-bold text-sm uppercase text-emerald-600">
                      CHECK HÀNG LOẠT SĐT (NỘI BỘ SHOP)
                    </h3>
                    <a
                      href="https://account.garena.com/recovery?locale=vi-VN#/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-blue-600 hover:underline inline-flex items-center gap-1"
                    >
                      Mở Garena Recovery thủ công <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <textarea
                    rows={3}
                    value={bulkCheckText}
                    onChange={(e) => setBulkCheckText(e.target.value)}
                    placeholder={'Dán danh sách SĐT cần check slot (mỗi dòng 1 số):\n0901234567\n0912345678\n0987654321'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch<NonNullable<typeof bulkCheckResult>>(
                        '/api/admin/garena-phones/bulk-check',
                        {
                          method: 'POST',
                          body: JSON.stringify({ phonesText: bulkCheckText }),
                        }
                      );
                      setBulkCheckResult(res);
                      pushToast(
                        'info',
                        `Đã check ${res.summary.checkedCount} SĐT: ${res.summary.emptyCount} chưa dùng, ${res.summary.partialCount} còn slot, ${res.summary.fullCount} đã đầy 3/3!`
                      );
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                  >
                    CHECK HÀNG LOẠT NGAY
                  </button>
                </div>
              </div>

              {/* Bulk Check Notification & Results */}
              {bulkCheckResult && (
                <div className="bg-blue-50/80 dark:bg-blue-950/30 rounded-2xl p-5 border border-blue-200 dark:border-blue-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold text-blue-900 dark:text-blue-200">
                      Kết quả check {bulkCheckResult.summary.checkedCount} số: 🟢 {bulkCheckResult.summary.emptyCount} chưa dùng (0/3) • 🟡{' '}
                      {bulkCheckResult.summary.partialCount} còn slot (1/3 - 2/3) • 🔴 {bulkCheckResult.summary.fullCount} đã đầy (3/3)
                    </div>
                    <button
                      type="button"
                      onClick={() => setBulkCheckResult(null)}
                      className="text-xs font-bold text-slate-500 hover:underline cursor-pointer"
                    >
                      Đóng kết quả
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                    {bulkCheckResult.results.map((r) => (
                      <div
                        key={r.phone}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-mono font-extrabold text-sm">{r.phone}</div>
                          <div className="text-[11px] text-slate-500">
                            {r.usedCount}/3 •{' '}
                            {r.usedCount === 0
                              ? '🟢 Chưa dùng'
                              : r.usedCount >= 3
                              ? '🔴 Đã đầy'
                              : `🟡 Còn ${r.remainingSlots} slot`}
                          </div>
                        </div>
                        {!r.inDb ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch('/api/admin/garena-phones', {
                                method: 'POST',
                                body: JSON.stringify({ phone: r.phone }),
                              });
                              pushToast('success', `Đã lưu ${r.phone} vào danh sách!`);
                              loadTab('phones');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold text-[11px] cursor-pointer shrink-0"
                          >
                            + Lưu SĐT
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setViewingPhoneId(r.phoneId)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold text-[11px] cursor-pointer shrink-0"
                          >
                            Xem
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search Bar + Table */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 flex flex-wrap gap-2.5 text-xs">
                <input
                  type="text"
                  value={phoneSearch}
                  onChange={(e) => setPhoneSearch(e.target.value)}
                  placeholder="Tìm nhanh SĐT, tên acc Garena hoặc mã acc..."
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <select
                  value={phoneStatusFilter}
                  onChange={(e) => {
                    setPhoneStatusFilter(e.target.value);
                    setTimeout(() => loadTab('phones'), 0);
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="empty">🟢 0/3 Chưa dùng</option>
                  <option value="partial">🟡 1/3 - 2/3 Còn slot</option>
                  <option value="full">🔴 3/3 Đã đầy</option>
                </select>
                <button
                  type="button"
                  onClick={() => loadTab('phones')}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" /> Tìm kiếm
                </button>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                {checkedPhoneInfo && (
                  <div className="m-3 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold">Kiểm tra SĐT </span>
                      <span className="font-mono font-extrabold text-blue-700 dark:text-blue-300">
                        {checkedPhoneInfo.phone}
                      </span>
                      <span>: </span>
                      <strong
                        className={
                          checkedPhoneInfo.usedCount === 0
                            ? 'text-emerald-700'
                            : checkedPhoneInfo.usedCount >= 3
                            ? 'text-red-600'
                            : 'text-amber-700'
                        }
                      >
                        {checkedPhoneInfo.usedCount}/3 —{' '}
                        {checkedPhoneInfo.usedCount === 0
                          ? '🟢 Chưa dùng (trống 3 slot)'
                          : checkedPhoneInfo.usedCount >= 3
                          ? '🔴 Đã đầy (đủ 3/3)'
                          : `🟡 Còn ${checkedPhoneInfo.remainingSlots} slot`}
                      </strong>
                      {checkedPhoneInfo.accounts.length > 0 && (
                        <span className="text-slate-600 dark:text-slate-300 ml-2">
                          ({checkedPhoneInfo.accounts.map((a) => a.garena_username).join(', ')})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(checkedPhoneInfo.phone);
                          pushToast('info', `Đã copy ${checkedPhoneInfo.phone} — dán vào trang Garena Recovery!`);
                          window.open('https://account.garena.com/recovery?locale=vi-VN#/', '_blank', 'noopener,noreferrer');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        Copy &amp; Check trên Garena <ExternalLink className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCheckedPhoneInfo(null)}
                        className="text-slate-500 hover:underline font-bold cursor-pointer"
                      >
                        Đóng
                      </button>
                    </div>
                  </div>
                )}
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Số điện thoại</th>
                      <th className="px-4 py-3">Đã dùng</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Tài khoản đang gắn</th>
                      <th className="px-4 py-3">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {garenaPhones.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono font-extrabold text-slate-900 dark:text-white">
                          <div>{p.phone}</div>
                          {p.note && <div className="text-[11px] font-sans font-normal text-slate-400">{p.note}</div>}
                        </td>
                        <td className="px-4 py-3 font-extrabold">
                          <span
                            className={
                              p.usedCount === 0
                                ? 'text-emerald-600'
                                : p.usedCount >= 3
                                ? 'text-red-600'
                                : 'text-amber-600'
                            }
                          >
                            {p.usedCount}/3
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold">
                          {p.usedCount === 0 ? (
                            <span className="px-2.5 py-1 rounded-full text-xs bg-emerald-100 text-emerald-700">
                              🟢 Chưa dùng
                            </span>
                          ) : p.usedCount >= 3 ? (
                            <span className="px-2.5 py-1 rounded-full text-xs bg-red-100 text-red-700">
                              🔴 Đã đầy
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-xs bg-amber-100 text-amber-800">
                              🟡 Còn {p.remainingSlots} slot
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {p.accounts.length > 0
                            ? p.accounts.map((a) => a.garena_username).join(', ')
                            : 'Chưa gắn tài khoản nào'}
                        </td>
                        <td className="px-4 py-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await apiFetch<{
                                results: Array<{
                                  phone: string;
                                  usedCount: number;
                                  remainingSlots: number;
                                  accounts: Array<{ garena_username: string }>;
                                }>;
                              }>('/api/admin/garena-phones/bulk-check', {
                                method: 'POST',
                                body: JSON.stringify({ phonesText: p.phone }),
                              });
                              const row = res.results[0];
                              if (row) {
                                setCheckedPhoneInfo(row);
                                const statusMsg =
                                  row.usedCount === 0
                                    ? '🟢 Chưa dùng (0/3)'
                                    : row.usedCount >= 3
                                    ? '🔴 Đã đầy (3/3)'
                                    : `🟡 Còn ${row.remainingSlots} slot (${row.usedCount}/3)`;
                                pushToast('info', `${row.phone}: ${statusMsg}`);
                              }
                              loadTab('phones');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Check
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBindAccForm({ garena_username: '', stock_code: '', note: '' });
                              setViewingPhoneId(p.id);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Xem
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/garena-phones/${p.id}`, { method: 'DELETE' });
                              pushToast('info', `Đã xóa SĐT ${p.phone}`);
                              loadTab('phones');
                            }}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                            title="Xóa số điện thoại"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {garenaPhones.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          Chưa có số điện thoại nào. Hãy thêm số ở khung phía trên để bắt đầu theo dõi slot 0/3 - 3/3.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Modal Xem & Gắn tối đa 3 tài khoản Garena */}
              {viewingPhoneId !== null && (() => {
                const currentPhone = garenaPhones.find((x) => x.id === viewingPhoneId);
                if (!currentPhone) return null;
                return (
                  <div
                    className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
                    onClick={() => setViewingPhoneId(null)}
                  >
                    <div
                      className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-2xl"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                        <div>
                          <h3 className="font-nav font-extrabold text-lg">
                            SĐT: <span className="font-mono text-blue-600">{currentPhone.phone}</span>
                          </h3>
                          <p className="text-xs text-slate-500">
                            Đã gắn: <strong>{currentPhone.usedCount}/3</strong> tài khoản Garena
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setViewingPhoneId(null)}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="space-y-2">
                        {currentPhone.accounts.map((acc, idx) => (
                          <div
                            key={acc.id}
                            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <div className="font-bold">
                                #{idx + 1}: <span className="text-blue-600">{acc.garena_username}</span>
                                {acc.stock_code && (
                                  <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px]">
                                    MS: {acc.stock_code}
                                  </span>
                                )}
                              </div>
                              {acc.note && <div className="text-slate-400 mt-0.5">{acc.note}</div>}
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/garena-phones/accounts/${acc.id}`, {
                                  method: 'DELETE',
                                });
                                pushToast('info', 'Đã gỡ tài khoản khỏi số điện thoại!');
                                loadTab('phones');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-red-100 text-red-700 font-bold cursor-pointer"
                            >
                              Gỡ
                            </button>
                          </div>
                        ))}
                        {currentPhone.accounts.length === 0 && (
                          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs text-center font-semibold">
                            🟢 Số này chưa gắn tài khoản Garena nào (còn đủ 3 slot trống).
                          </div>
                        )}
                      </div>

                      {currentPhone.usedCount < 3 ? (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                          <div className="font-bold text-slate-700 dark:text-slate-200">
                            + Gắn thêm tài khoản Garena (còn {currentPhone.remainingSlots} slot)
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={bindAccForm.garena_username}
                              onChange={(e) => setBindAccForm({ ...bindAccForm, garena_username: e.target.value })}
                              placeholder="Tên đăng nhập Garena..."
                              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                            />
                            <input
                              type="text"
                              value={bindAccForm.stock_code}
                              onChange={(e) => setBindAccForm({ ...bindAccForm, stock_code: e.target.value })}
                              placeholder="Mã acc trên shop (tuỳ chọn)..."
                              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                            />
                          </div>
                          <input
                            type="text"
                            value={bindAccForm.note}
                            onChange={(e) => setBindAccForm({ ...bindAccForm, note: e.target.value })}
                            placeholder="Ghi chú (ví dụ: Acc REG SS, Đã đổi MK...)..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/garena-phones/${currentPhone.id}/accounts`, {
                                method: 'POST',
                                body: JSON.stringify(bindAccForm),
                              });
                              setBindAccForm({ garena_username: '', stock_code: '', note: '' });
                              pushToast('success', 'Đã gắn tài khoản Garena vào SĐT!');
                              loadTab('phones');
                            }}
                            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
                          >
                            GẮN TÀI KHOẢN ({currentPhone.usedCount + 1}/3)
                          </button>
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300 text-center">
                          🔴 Số điện thoại này đã gắn đủ tối đa 3/3 tài khoản Garena!
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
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
        </main>
      </div>
    </div>
  );
};
