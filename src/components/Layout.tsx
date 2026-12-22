import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  History,
  Boxes,
  UserCircle,
  Wallet,
  ArrowLeftRight,
  Newspaper,
  LogOut,
  LogIn,
  UserPlus,
  ChevronDown,
  ChevronRight,
  Globe,
  Moon,
  Sun,
  Palette,
  Menu,
  X,
  Shield,
  ArrowUp,
  Phone,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatVnd } from '../lib/api';
import { ShopLogo } from './ShopLogo';
import { ThemeCustomizer } from './ThemeCustomizer';
import { AuthModal } from './AuthModal';

interface NavSubItem {
  label: string;
  to: string;
}

interface NavItem {
  id: string;
  label: string;
  to?: string;
  icon: React.ReactNode;
  gradient: string;
  children?: NavSubItem[];
  requireAuth?: boolean;
}

const MENU_ITEMS: NavItem[] = [
  {
    id: 'home',
    label: 'TRANG CHỦ',
    to: '/home',
    icon: <Home className="w-4 h-4" />,
    gradient: 'linear-gradient(135deg, #3b82f6, #1d4ed8)',
  },
  {
    id: 'history',
    label: 'LỊCH SỬ MUA',
    icon: <History className="w-4 h-4" />,
    gradient: 'linear-gradient(135deg, #22c55e, #15803d)',
    children: [
      { label: 'Tài khoản loại 1', to: '/lich-su-mua/loai-1' },
      { label: 'Tài khoản loại 2', to: '/lich-su-mua/loai-2' },
    ],
  },
  {
    id: 'services',
    label: 'DỊCH VỤ KHÁC',
    icon: <Boxes className="w-4 h-4" />,
    gradient: 'linear-gradient(135deg, #f97316, #ea580c)',
    children: [
      { label: 'Tiếp thị liên kết', to: '/dich-vu/tiep-thi-lien-ket' },
      { label: 'Đơn hàng dịch vụ', to: '/dich-vu/don-hang-dich-vu' },
      { label: 'Đơn hàng vật phẩm', to: '/dich-vu/don-hang-vat-pham' },
      { label: 'Rút thưởng (kho cũ)', to: '/dich-vu/rut-thuong-cu' },
      { label: 'Rút thưởng trò chơi', to: '/dich-vu/rut-thuong-tro-choi' },
      { label: 'Lịch sử vật phẩm', to: '/dich-vu/lich-su-vat-pham' },
    ],
  },
  {
    id: 'profile',
    label: 'HỒ SƠ',
    to: '/ho-so',
    icon: <UserCircle className="w-4 h-4" />,
    gradient: 'linear-gradient(135deg, #06b6d4, #0284c7)',
  },
  {
    id: 'deposit',
    label: 'NẠP TIỀN',
    to: '/nap-tien',
    icon: <Wallet className="w-4 h-4" />,
    gradient: 'linear-gradient(135deg, #ef4444, #b91c1c)',
  },
  {
    id: 'cashflow',
    label: 'DÒNG TIỀN',
    to: '/dong-tien',
    icon: <ArrowLeftRight className="w-4 h-4" />,
    gradient: 'linear-gradient(135deg, #64748b, #334155)',
  },
  {
    id: 'news',
    label: 'TIN TỨC',
    to: '/tin-tuc',
    icon: <Newspaper className="w-4 h-4" />,
    gradient: 'linear-gradient(135deg, #14b8a6, #0f766e)',
  },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    settings,
    loading,
    openAuthModal,
    themeConfig,
    updateThemeConfig,
    toasts,
    logout,
    pushToast,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [expandedSideIds, setExpandedSideIds] = useState<Record<string, boolean>>({});
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
    setUserDropdownOpen(false);
    setOpenDropdownId(null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 280);
      setScrolled(window.scrollY > 16);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isSemiDark = themeConfig.theme === 'semi-dark';
  const navSurfaceClass = isSemiDark
    ? 'bg-slate-900 text-slate-100 border-slate-800'
    : 'bg-white/95 dark:bg-slate-800/95 text-slate-800 dark:text-slate-100 border-slate-200/80 dark:border-slate-700/80';

  const containerClass =
    themeConfig.contentWidth === 'boxed' ? 'max-w-[1320px] mx-auto w-full' : 'w-full px-3 sm:px-6';

  const isVertical = themeConfig.menuLayout === 'vertical' && !themeConfig.menuHidden;
  const sidebarWidth = themeConfig.menuCollapsed ? 'xl:w-[76px]' : 'xl:w-[252px]';

  function toggleSideSub(id: string) {
    setExpandedSideIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function renderUserPill() {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setUserDropdownOpen((v) => !v)}
          className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/90 hover:border-[var(--primary-color)] transition cursor-pointer"
        >
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shadow-sm ring-2 ring-blue-400/50"
            style={{
              background: 'linear-gradient(135deg, var(--primary-color), var(--secondary-color))',
            }}
          >
            {user ? user.username.slice(0, 2).toUpperCase() : 'K'}
          </span>
          <div className="text-left leading-tight whitespace-nowrap">
            <div className="text-xs font-bold font-nav max-w-[96px] truncate">
              {user ? user.username : 'Khách'}
            </div>
            <div className="text-[11px] font-bold text-[var(--primary-color)] dark:text-blue-400 whitespace-nowrap">
              {formatVnd(user ? user.balance : 0)}
            </div>
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        </button>

        {userDropdownOpen && (
          <div className="absolute right-0 mt-2 w-52 rounded-xl bg-white dark:bg-slate-800 shadow-2xl border border-slate-200 dark:border-slate-700 py-1.5 z-50 font-body text-sm">
            {!user ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setUserDropdownOpen(false);
                    openAuthModal('login');
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2.5 cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-[var(--primary-color)]" /> Đăng Nhập
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUserDropdownOpen(false);
                    openAuthModal('register');
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-emerald-500" /> Tạo Tài Khoản
                </button>
              </>
            ) : (
              <>
                <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-700 text-xs text-slate-500">
                  Số dư: <strong className="text-[var(--primary-color)]">{formatVnd(user.balance)}</strong>
                </div>
                <Link
                  to="/ho-so"
                  className="px-4 py-2 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2.5"
                >
                  <UserCircle className="w-4 h-4 text-cyan-500" /> Hồ Sơ Cá Nhân
                </Link>
                <Link
                  to="/nap-tien"
                  className="px-4 py-2 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2.5"
                >
                  <Wallet className="w-4 h-4 text-red-500" /> Nạp Tiền
                </Link>
                {user.role === 'admin' && (
                  <Link
                    to="/admin"
                    className="px-4 py-2 hover:bg-violet-50 dark:hover:bg-violet-950/50 text-violet-600 dark:text-violet-400 font-semibold flex items-center gap-2.5"
                  >
                    <Shield className="w-4 h-4" /> Trang Quản Trị
                  </Link>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/home');
                  }}
                  className="w-full px-4 py-2 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" /> Đăng Xuất
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  function renderUtilityButtons() {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          title="Ngôn ngữ: Tiếng Việt (VNĐ)"
          onClick={() => pushToast('info', 'Hệ thống đang hiển thị Tiếng Việt (VNĐ).')}
          className="hidden sm:flex w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 items-center justify-center text-sky-600 dark:text-sky-400 transition cursor-pointer"
        >
          <Globe className="w-4 h-4" />
        </button>

        <button
          id="themeMood"
          type="button"
          title="Chuyển chế độ Sáng / Tối"
          onClick={() =>
            updateThemeConfig({ theme: themeConfig.theme === 'dark' ? 'light' : 'dark' })
          }
          className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center transition cursor-pointer"
        >
          {themeConfig.theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-slate-700" />
          )}
        </button>

        <button
          id="grayScale"
          type="button"
          title="Bật / tắt bộ lọc xám (Grayscale)"
          onClick={() => updateThemeConfig({ grayscale: !themeConfig.grayscale })}
          className={`hidden sm:flex w-9 h-9 rounded-full items-center justify-center transition cursor-pointer ${
            themeConfig.grayscale
              ? 'bg-[var(--primary-color)] text-white'
              : 'bg-slate-100 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <Palette className="w-4 h-4" />
        </button>

        {renderUserPill()}
      </div>
    );
  }

  const navbarPositionClass =
    themeConfig.navbarType === 'floating'
      ? 'sticky top-2.5 z-40 w-full mx-auto px-2 sm:px-4'
      : themeConfig.navbarType === 'sticky'
      ? 'sticky top-0 z-40 w-full'
      : 'relative z-40 w-full';

  return (
    <div className="min-h-screen flex flex-col">
      {loading && (
        <div className="pace-bar">
          <div className="pace-bar-inner" />
        </div>
      )}

      {/* Toast Stack */}
      <div className="fixed top-4 right-4 z-[60] space-y-2 max-w-sm w-full pointer-events-none px-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border text-sm font-body font-medium backdrop-blur-md transition-all ${
              t.type === 'success'
                ? 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                : t.type === 'error'
                ? 'bg-red-50/95 dark:bg-red-950/95 border-red-300 dark:border-red-700 text-red-800 dark:text-red-200'
                : 'bg-white/95 dark:bg-slate-800/95 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
            ) : t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
            ) : (
              <Info className="w-4 h-4 shrink-0 text-blue-500" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>

      {/* Main Layout Shell */}
      <div className="flex flex-1">
        {/* Vertical Sidebar (Desktop when menuLayout === 'vertical') */}
        {isVertical && (
          <aside
            className={`hidden xl:flex flex-col shrink-0 ${sidebarWidth} border-r transition-all duration-200 sticky top-0 h-screen z-30 ${navSurfaceClass}`}
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-700/70">
              <Link to="/home">
                <ShopLogo compact={themeConfig.menuCollapsed} />
              </Link>
              <button
                id="sidebar_type"
                type="button"
                onClick={() => updateThemeConfig({ menuCollapsed: !themeConfig.menuCollapsed })}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                title="Thu gọn / Mở rộng menu"
              >
                {themeConfig.menuCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
              {!themeConfig.menuCollapsed && (
                <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  MENU
                </div>
              )}
              {MENU_ITEMS.map((item) => {
                const isActive = item.to && location.pathname === item.to;
                const isExpanded = Boolean(expandedSideIds[item.id]);
                return (
                  <div key={item.id}>
                    {item.to ? (
                      <Link
                        to={item.to}
                        className={`group flex items-center gap-3 px-2.5 py-2 rounded-xl font-nav text-xs transition ${
                          isActive
                            ? 'bg-[var(--primary-color)] text-white shadow-md'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        <span className="menu-icon-wrapper" style={{ background: item.gradient }}>
                          {item.icon}
                        </span>
                        {!themeConfig.menuCollapsed && <span className="truncate">{item.label}</span>}
                      </Link>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleSideSub(item.id)}
                          className="w-full group flex items-center justify-between px-2.5 py-2 rounded-xl font-nav text-xs hover:bg-slate-100 dark:hover:bg-slate-700/60 cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <span className="menu-icon-wrapper" style={{ background: item.gradient }}>
                              {item.icon}
                            </span>
                            {!themeConfig.menuCollapsed && <span>{item.label}</span>}
                          </div>
                          {!themeConfig.menuCollapsed &&
                            (isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ))}
                        </button>
                        {isExpanded && !themeConfig.menuCollapsed && item.children && (
                          <div className="ml-10 mt-1 space-y-1 border-l border-slate-200 dark:border-slate-700 pl-2.5">
                            {item.children.map((sub) => (
                              <Link
                                key={sub.to}
                                to={sub.to}
                                className="block py-1.5 px-2 rounded-lg text-xs font-body hover:text-[var(--primary-color)] hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                {sub.label}
                              </Link>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}

              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  className={`group flex items-center gap-3 px-2.5 py-2 rounded-xl font-nav text-xs transition ${
                    location.pathname.startsWith('/admin')
                      ? 'bg-violet-600 text-white shadow-md'
                      : 'text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40'
                  }`}
                >
                  <span
                    className="menu-icon-wrapper"
                    style={{ background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)' }}
                  >
                    <Shield className="w-4 h-4" />
                  </span>
                  {!themeConfig.menuCollapsed && <span>QUẢN TRỊ ADMIN</span>}
                </Link>
              )}

              {user && (
                <button
                  type="button"
                  onClick={logout}
                  className="w-full group flex items-center gap-3 px-2.5 py-2 rounded-xl font-nav text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  <span
                    className="menu-icon-wrapper"
                    style={{ background: 'linear-gradient(135deg, #f43f5e, #be123c)' }}
                  >
                    <LogOut className="w-4 h-4" />
                  </span>
                  {!themeConfig.menuCollapsed && <span>ĐĂNG XUẤT</span>}
                </button>
              )}
            </div>
          </aside>
        )}

        {/* Right Content Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Navbar */}
          {themeConfig.navbarType !== 'hidden' && (
            <header className={navbarPositionClass}>
              <div
                className={`${
                  themeConfig.navbarType === 'floating'
                    ? `${containerClass} rounded-2xl border shadow-lg ${
                        scrolled ? 'backdrop-blur-md' : ''
                      }`
                    : 'w-full border-b shadow-sm'
                } ${navSurfaceClass} transition-all`}
              >
                <div
                  className={`${
                    themeConfig.navbarType === 'floating' ? 'px-3 sm:px-5' : `${containerClass} px-3 sm:px-5`
                  } h-16 flex items-center justify-between gap-2`}
                >
                  {/* Left: Hamburger (mobile) + Logo */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen(true)}
                      aria-label="Mở menu"
                      className="xl:hidden w-9 h-9 rounded-xl bg-[var(--primary-color)] text-white flex items-center justify-center shadow cursor-pointer"
                    >
                      <Menu className="w-5 h-5" />
                    </button>
                    <Link to="/home" className={isVertical ? 'xl:hidden' : ''}>
                      <ShopLogo />
                    </Link>
                  </div>

                  {/* Center: Horizontal Navigation Links */}
                  {themeConfig.menuLayout === 'horizontal' && !themeConfig.menuHidden && (
                    <nav className="hidden xl:flex items-center gap-0.5 whitespace-nowrap">
                      {MENU_ITEMS.map((item) => {
                        const isActive = item.to && location.pathname === item.to;
                        const isOpen = openDropdownId === item.id;
                        if (item.to) {
                          return (
                            <Link
                              key={item.id}
                              to={item.to}
                              className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-xl font-nav text-[11.5px] tracking-wide whitespace-nowrap transition ${
                                isActive
                                  ? 'text-[var(--primary-color)] bg-blue-50/80 dark:bg-blue-950/40'
                                  : 'hover:bg-slate-100/80 dark:hover:bg-slate-700/60'
                              }`}
                            >
                              <span
                                className="menu-icon-wrapper !w-6 !h-6"
                                style={{ background: item.gradient }}
                              >
                                {item.icon}
                              </span>
                              <span>{item.label}</span>
                            </Link>
                          );
                        }
                        return (
                          <div
                            key={item.id}
                            className="relative"
                            onMouseEnter={() => setOpenDropdownId(item.id)}
                            onMouseLeave={() => setOpenDropdownId(null)}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setOpenDropdownId(isOpen ? null : item.id)
                              }
                              className="group flex items-center gap-1.5 px-2 py-1.5 rounded-xl font-nav text-[11.5px] tracking-wide whitespace-nowrap hover:bg-slate-100/80 dark:hover:bg-slate-700/60 transition cursor-pointer"
                            >
                              <span
                                className="menu-icon-wrapper !w-6 !h-6"
                                style={{ background: item.gradient }}
                              >
                                {item.icon}
                              </span>
                              <span>{item.label}</span>
                              <ChevronDown className="w-3 h-3 opacity-60" />
                            </button>
                            {isOpen && item.children && (
                              <div className="absolute left-0 top-full pt-1.5 z-50">
                                <div className="w-56 rounded-xl bg-white dark:bg-slate-800 shadow-2xl border border-slate-200 dark:border-slate-700 py-1.5 font-body text-sm text-slate-700 dark:text-slate-200">
                                  {item.children.map((sub) => (
                                    <Link
                                      key={sub.to}
                                      to={sub.to}
                                      className="block px-4 py-2 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-[var(--primary-color)] transition"
                                    >
                                      {sub.label}
                                    </Link>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {user?.role === 'admin' && (
                        <Link
                          to="/admin"
                          className="group flex items-center gap-1.5 px-2 py-1.5 rounded-xl font-nav text-[11.5px] whitespace-nowrap text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40"
                        >
                          <span
                            className="menu-icon-wrapper !w-6 !h-6"
                            style={{ background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)' }}
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </span>
                          <span>ADMIN</span>
                        </Link>
                      )}
                    </nav>
                  )}

                  {/* Right Utilities */}
                  {renderUtilityButtons()}
                </div>
              </div>
            </header>
          )}

          {/* Main Page Body */}
          <main className={`flex-1 py-5 px-3 sm:px-5 ${containerClass}`}>{children}</main>

          {/* Footer */}
          {themeConfig.footerType !== 'hidden' && (
            <footer
              className={`mt-10 ${
                themeConfig.footerType === 'sticky' ? 'sticky bottom-0 z-30' : ''
              }`}
            >
              <div className="bg-[#1b1a1a] text-white py-9 px-4">
                <div className="max-w-6xl mx-auto">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-center items-center">
                    <div className="space-y-3 flex flex-col items-center">
                      <ShopLogo footer />
                      <p className="text-sm font-bold uppercase tracking-wide text-slate-200 max-w-md">
                        {settings.shop_tagline ||
                          'CHÀO MỪNG BẠN ĐẾN VỚI SHOPMINH5 - SHOP BÁN TÀI KHOẢN GAME UY TÍN CHẤT LƯỢNG'}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <h4 className="text-xl font-bold uppercase tracking-wider">
                        LIÊN HỆ HỖ TRỢ
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                        {settings.support_greeting ||
                          'CHÚNG TÔI Ở ĐÂY! Luôn đặt uy tín lên hàng đầu.'}{' '}
                        Thời gian hỗ trợ:{' '}
                        <span className="text-amber-300 font-semibold">
                          {settings.support_hours || 'Sáng: 8h00 -> 11h30 | Chiều: 13h00 -> 22h00'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <a
                      href={settings.facebook_link || 'https://www.facebook.com/tuanminh02.gdtg'}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-1.5 rounded-lg border border-slate-600 hover:border-blue-500 hover:bg-blue-600/20 text-xs font-body font-semibold flex items-center gap-2 transition"
                    >
                      <span className="font-bold text-blue-400">f</span> Facebook
                    </a>
                    <a
                      href={`tel:${(settings.zalo_number || '0855809219').replace(/\./g, '')}`}
                      className="px-4 py-1.5 rounded-lg border border-slate-600 hover:border-emerald-500 hover:bg-emerald-600/20 text-xs font-body font-semibold flex items-center gap-2 transition"
                    >
                      <Phone className="w-3.5 h-3.5 text-emerald-400" />
                      {settings.zalo_number || '0855809219'}
                    </a>
                    <a
                      href={settings.zalo_link || 'https://zalo.me/0855809219'}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-1.5 rounded-lg border border-slate-600 hover:border-sky-500 hover:bg-sky-600/20 text-xs font-body font-semibold flex items-center gap-2 transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-sky-400" /> Zalo: {settings.zalo_number || '0855809219'}
                    </a>
                  </div>
                </div>
              </div>

              <div className="bg-slate-950 border-t border-slate-800 text-slate-400 py-3.5 px-4 text-xs font-body">
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
                  <span>
                    {settings.footer_copyright || '© 2026 shopminh5. Tất cả quyền được bảo lưu.'}
                  </span>
                  <span>
                    {settings.footer_credit || 'Phát triển bởi SHOPMINH5 • v3.1.0'}
                  </span>
                </div>
              </div>
            </footer>
          )}
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full shadow-2xl p-4 flex flex-col overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <ShopLogo />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-4 space-y-1.5 flex-1">
              {MENU_ITEMS.map((item) => (
                <div key={item.id}>
                  {item.to ? (
                    <Link
                      to={item.to}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl font-nav text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="menu-icon-wrapper" style={{ background: item.gradient }}>
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </Link>
                  ) : (
                    <div>
                      <button
                        type="button"
                        onClick={() => toggleSideSub(item.id)}
                        className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl font-nav text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span className="menu-icon-wrapper" style={{ background: item.gradient }}>
                            {item.icon}
                          </span>
                          <span>{item.label}</span>
                        </div>
                        <ChevronDown className="w-4 h-4" />
                      </button>
                      {expandedSideIds[item.id] && item.children && (
                        <div className="ml-10 space-y-1 border-l border-slate-200 dark:border-slate-700 pl-3 py-1">
                          {item.children.map((sub) => (
                            <Link
                              key={sub.to}
                              to={sub.to}
                              className="block py-1.5 text-xs font-body text-slate-600 dark:text-slate-300 hover:text-[var(--primary-color)]"
                            >
                              {sub.label}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl font-nav text-xs text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/30"
                >
                  <span
                    className="menu-icon-wrapper"
                    style={{ background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)' }}
                  >
                    <Shield className="w-4 h-4" />
                  </span>
                  <span>TRANG QUẢN TRỊ</span>
                </Link>
              )}
              {user && (
                <button
                  type="button"
                  onClick={logout}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl font-nav text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  <span
                    className="menu-icon-wrapper"
                    style={{ background: 'linear-gradient(135deg, #f43f5e, #be123c)' }}
                  >
                    <LogOut className="w-4 h-4" />
                  </span>
                  <span>ĐĂNG XUẤT</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Contact Buttons + Scroll to Top */}
      <div className="contact-button fixed right-4 bottom-24 z-40 flex flex-col gap-3">
        <a
          href={settings.facebook_link || 'https://www.facebook.com/tuanminh02.gdtg'}
          target="_blank"
          rel="noreferrer"
          title="Facebook Hỗ Trợ"
          className="w-12 h-12 rounded-full bg-[#1877f2] text-white shadow-xl flex items-center justify-center font-bold text-xl border-2 border-white"
        >
          f
        </a>
        <a
          href={settings.zalo_link || 'https://zalo.me/0855809219'}
          target="_blank"
          rel="noreferrer"
          title={`Zalo Hỗ Trợ: ${settings.zalo_number || '0855809219'}`}
          className="w-12 h-12 rounded-full bg-[#0068ff] text-white shadow-xl flex items-center justify-center font-bold text-xs border-2 border-white"
        >
          Zalo
        </a>
      </div>

      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Lên đầu trang"
          className="fixed right-4 bottom-6 z-40 w-10 h-10 rounded-full bg-[var(--primary-color)] text-white shadow-xl flex items-center justify-center hover:scale-110 transition cursor-pointer"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      <ThemeCustomizer />
      <AuthModal />
    </div>
  );
};
