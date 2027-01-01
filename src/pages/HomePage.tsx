import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Trophy,
  Bell,
  ShoppingCart,
  Search,
  ArrowRight,
  Users,
  KeyRound,
  Headphones,
  ImagePlus,
  CheckCircle,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, formatVnd } from '../lib/api';
import { useApp } from '../context/AppContext';
import { LazyImage } from '../components/LazyImage';

interface NoticeLine {
  prefix: string;
  highlight: string;
  suffix: string;
}

interface ProductItem {
  id: number;
  name: string;
  slug: string;
  price: number;
  price_label?: string;
  original_price: number;
  image: string;
  type: 'blind_bag' | 'account_select' | 'item' | 'service';
  badge_text: string;
  sold_count: number;
  available_stock: number;
}

interface ProductGroup {
  id: number;
  name: string;
  has_search: boolean;
  products: ProductItem[];
}

interface HomeResponse {
  settings: Record<string, string>;
  topDeposits: Array<{ rank: number; username: string; total: number }>;
  recentPurchases: Array<{
    orderCode: string;
    price: number;
    createdAt: string;
    username: string;
    productName: string;
  }>;
  groups: ProductGroup[];
}

export const HomePage: React.FC = () => {
  const { setLoading } = useApp();
  const [data, setData] = useState<HomeResponse | null>(null);
  const [groupQueries, setGroupQueries] = useState<Record<number, string>>({});
  const [showWelcomePopup, setShowWelcomePopup] = useState(() => {
    return !sessionStorage.getItem('nexus_welcome_ack');
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<HomeResponse>('/api/store/home')
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setLoading]);

  const settings = data?.settings || {};

  let noticeLines: NoticeLine[] = [];
  try {
    noticeLines = JSON.parse(settings.notice_lines || '[]');
  } catch {
    noticeLines = [];
  }

  const now = new Date();
  const monthLabel = `${now.getMonth() + 1}/${now.getFullYear()}`;

  return (
    <div className="space-y-6">
      {/* SweetAlert2-style Initial Notice Modal */}
      {showWelcomePopup && data && (
        <div
          className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4"
          onClick={() => {
            sessionStorage.setItem('nexus_welcome_ack', '1');
            setShowWelcomePopup(false);
          }}
        >
          <div
            className="swal2-popup w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl shadow-2xl p-6 text-center space-y-4 border border-slate-200 dark:border-slate-700 font-body"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-16 h-16 rounded-full mx-auto bg-blue-50 dark:bg-blue-950/60 border-4 border-blue-200 dark:border-blue-800 flex items-center justify-center text-[var(--primary-color)]">
              <Bell className="w-8 h-8 animate-bounce" />
            </div>
            <h2 className="text-xl font-bold font-nav uppercase text-slate-800 dark:text-white">
              {settings.popup_title || 'THÔNG BÁO HỆ THỐNG'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {settings.popup_content}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <a
                href={settings.zalo_link || 'https://zalo.me/0855809219'}
                target="_blank"
                rel="noreferrer"
                className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-bold text-sm inline-flex items-center gap-2 shadow-md transition"
              >
                <Headphones className="w-4 h-4" />
                Liên hệ Zalo ({settings.zalo_number || '0855809219'})
              </a>
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem('nexus_welcome_ack', '1');
                  setShowWelcomePopup(false);
                }}
                className="px-6 py-2.5 rounded-xl border-2 border-[var(--primary-color)] text-[var(--primary-color)] hover:bg-[var(--primary-color)] hover:text-white font-bold text-sm transition cursor-pointer"
              >
                OK, ĐÃ HIỂU
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. Hero Grid: Static Banner (2 cols) + TOP Nạp Tháng (1 col) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {/* Banner inside Rotating Conic Border */}
        <div className="lg:col-span-2 video-border-wrap">
          <div className="relative aspect-video lg:aspect-auto lg:h-[374px] w-full rounded-[11px] overflow-hidden bg-black flex items-center justify-center">
            <img
              src={settings.banner_image || '/art/shopminh5-hero.jpg'}
              alt={settings.shop_name || 'SHOPMINH5'}
              className="w-full h-full object-contain"
            />
          </div>
        </div>

        {/* 2. TOP Nạp Tháng Card + 3. Nút Nạp tiền ngay */}
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col justify-between lg:h-[380px]">
          <div>
            <div
              className="py-3 px-4 text-white text-center font-bold text-base tracking-wide flex items-center justify-center gap-2"
              style={{
                background:
                  'linear-gradient(135deg, var(--primary-color), color-mix(in srgb, var(--primary-color) 65%, #000))',
              }}
            >
              <Trophy className="w-5 h-5 text-amber-300" />
              <span>TOP Nạp Tháng {monthLabel}</span>
            </div>

            <div className="p-3 space-y-2">
              {(data?.topDeposits || []).map((row) => {
                const rankClass =
                  row.rank === 1
                    ? 'rank-1'
                    : row.rank === 2
                    ? 'rank-2'
                    : row.rank === 3
                    ? 'rank-3'
                    : 'bg-slate-50/70 dark:bg-slate-900/50';
                const badgeColors =
                  row.rank === 1
                    ? 'bg-amber-400 text-slate-950'
                    : row.rank === 2
                    ? 'bg-slate-300 text-slate-900'
                    : row.rank === 3
                    ? 'bg-orange-400 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300';

                return (
                  <div
                    key={row.rank}
                    className={`deposit-row ${rankClass} px-3 py-2 flex items-center justify-between text-sm`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm ${badgeColors}`}
                      >
                        {row.rank}
                      </span>
                      <span className="font-bold truncate text-slate-800 dark:text-slate-100">
                        {row.username}
                      </span>
                    </div>
                    <span className="font-bold text-red-600 dark:text-red-400 shrink-0">
                      +{formatVnd(row.total)}
                    </span>
                  </div>
                );
              })}
              {data && data.topDeposits.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-400 font-body">
                  Chưa có giao dịch nạp trong tháng này.
                </div>
              )}
            </div>
          </div>

          <div className="p-3 pt-0">
            <Link
              to="/nap-tien"
              className="w-full py-2.5 rounded-xl bg-[var(--primary-color)] hover:brightness-110 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition"
            >
              👉 NẠP TIỀN NGAY 👈
            </Link>
          </div>
        </div>
      </section>

      {/* 4. Khối thông báo chính thức */}
      <section className="bg-white dark:bg-slate-800 border-2 border-[var(--primary-color)] rounded-xl p-4 sm:p-5 text-center shadow-sm space-y-1.5">
        {noticeLines.map((line, i) => (
          <p
            key={i}
            className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 leading-relaxed"
          >
            {line.prefix}{' '}
            {line.highlight && (
              <span className="px-2 py-0.5 rounded bg-yellow-300 text-red-700 font-extrabold mx-1">
                {line.highlight}
              </span>
            )}
            {line.suffix}
          </p>
        ))}
      </section>

      {/* 4b & 5. Marquee Thông Báo + Mới Mua */}
      <section className="space-y-2.5">
        <div className="notice-bar notice-bar--announce bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 shadow-sm">
          <span className="notice-bar__accent" />
          <span className="notice-bar__icon w-7 h-7 rounded-full bg-[var(--primary-color)] text-white flex items-center justify-center shrink-0">
            <Bell className="w-3.5 h-3.5" />
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[var(--primary-color)] dark:text-blue-300 text-[11px] font-bold shrink-0">
            THÔNG BÁO
          </span>
          <div className="marquee-viewport text-xs sm:text-sm font-body font-semibold text-slate-700 dark:text-slate-200">
            <div className="marquee-content">
              <span>{settings.marquee_announce}</span>
              <span className="text-[var(--primary-color)]">•</span>
              <span>{settings.marquee_announce}</span>
            </div>
          </div>
        </div>

        <div className="notice-bar notice-bar--activity bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 shadow-sm">
          <span className="notice-bar__accent notice-bar__accent--green" />
          <span className="notice-bar__icon w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
            <ShoppingCart className="w-3.5 h-3.5" />
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 text-[11px] font-bold shrink-0">
            • MỚI MUA
          </span>
          <div className="marquee-viewport text-xs sm:text-sm font-body">
            <div className="marquee-content">
              {[...(data?.recentPurchases || []), ...(data?.recentPurchases || [])].map((p, idx) => (
                <span key={idx} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                  <strong className="text-slate-900 dark:text-white">{p.username}</strong>
                  <span className="text-red-500 font-semibold">{formatRelativeTime(p.createdAt)}</span>
                  <span>đã mua</span>
                  <span className="text-[var(--primary-color)] dark:text-blue-400 font-bold">
                    {p.orderCode}
                  </span>
                  <span>- Giá</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    {formatVnd(p.price)}
                  </span>
                  <span className="text-slate-400 mx-1">|</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 6. Các nút nhanh (4 Pin Cards) */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 max-w-4xl mx-auto">
        <a
          href={settings.community_link || 'https://zalo.me/g/jvtrmm973'}
          target="_blank"
          rel="noreferrer"
          className="pin-card bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center justify-center gap-2 text-center shadow-sm"
        >
          <div className="pin-img w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow">
            <Users className="w-6 h-6" />
          </div>
          <span className="text-xs sm:text-sm font-bold uppercase text-slate-700 dark:text-slate-200">
            Box Săn Acc Đẹp
          </span>
        </a>

        <a
          href={settings.change_pass_guide_link || 'https://account.garena.com/'}
          target="_blank"
          rel="noreferrer"
          className="pin-card bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center justify-center gap-2 text-center shadow-sm"
        >
          <div className="pin-img w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-600 text-white flex items-center justify-center shadow">
            <KeyRound className="w-6 h-6" />
          </div>
          <span className="text-xs sm:text-sm font-bold uppercase text-slate-700 dark:text-slate-200">
            Đổi Mật Khẩu Acc
          </span>
        </a>

        <a
          href={settings.collage_link || 'https://shoptmin.com/'}
          target="_blank"
          rel="noreferrer"
          className="pin-card bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center justify-center gap-2 text-center shadow-sm"
        >
          <div className="pin-img w-12 h-12 rounded-xl bg-gradient-to-br from-fuchsia-500 to-rose-600 text-white flex items-center justify-center shadow">
            <ImagePlus className="w-6 h-6" />
          </div>
          <span className="text-xs sm:text-sm font-bold uppercase text-slate-700 dark:text-slate-200">
            Ghép Ảnh 50 Đ
          </span>
        </a>

        <a
          href={settings.zalo_link || 'https://zalo.me/0855809219'}
          target="_blank"
          rel="noreferrer"
          className="pin-card bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center justify-center gap-2 text-center shadow-sm"
        >
          <div className="pin-img w-12 h-12 rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white flex items-center justify-center shadow">
            <Headphones className="w-6 h-6" />
          </div>
          <span className="text-xs sm:text-sm font-bold uppercase text-slate-700 dark:text-slate-200">
            Hỗ Trợ Zalo ({settings.zalo_number || '0855809219'})
          </span>
        </a>
      </section>

      {/* 7. Danh sách nhóm sản phẩm */}
      <div id="danh-muc-san-pham" className="space-y-10 pt-2">
        {(data?.groups || []).map((group) => {
          const query = (groupQueries[group.id] || '').trim().toLowerCase();
          const filteredProducts = query
            ? group.products.filter((p) => p.name.toLowerCase().includes(query))
            : group.products;

          return (
            <section key={group.id} className="section-product space-y-5">
              <div className="text-center">
                <h1 className="category-name text-2xl sm:text-3xl font-extrabold uppercase tracking-wide">
                  {group.name}
                </h1>
                <div className="category-underline" />
              </div>

              {group.has_search && (
                <div className="max-w-md mx-auto group-search-box">
                  <div className="bg-white dark:bg-slate-800 rounded-[10.5px] px-3 py-2 flex items-center gap-2.5">
                    <Search className="w-4 h-4 text-[var(--primary-color)] shrink-0" />
                    <input
                      type="text"
                      value={groupQueries[group.id] || ''}
                      onChange={(e) =>
                        setGroupQueries((prev) => ({ ...prev, [group.id]: e.target.value }))
                      }
                      placeholder={`Tìm nhóm trong ${group.name}...`}
                      className="w-full bg-transparent text-sm font-body focus:outline-none text-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {filteredProducts.map((product) => {
                  const isServiceOrItem = product.type === 'service' || product.type === 'item';
                  const isOutOfStock = !isServiceOrItem && product.available_stock <= 0;

                  return (
                    <div
                      key={product.slug}
                      className="product-card-wrapper border-image-card"
                    >
                      <div className="product-card bg-white dark:bg-slate-800 rounded-[12.5px] overflow-hidden h-full flex flex-col">
                        <Link to={`/tai-khoan/${product.slug}`} className="block relative">
                          <LazyImage
                            src={product.image}
                            alt={product.name}
                            fit="contain"
                            className="aspect-[16/9] w-full !bg-slate-950"
                          />
                        </Link>

                        <div className="p-3 sm:p-4 flex-1 flex flex-col items-center justify-between text-center gap-2.5">
                          <div className="space-y-1">
                            <h2 className="text-sm sm:text-base font-extrabold uppercase text-slate-800 dark:text-white line-clamp-2">
                              {product.name}
                            </h2>
                            {product.badge_text && (
                              <div>
                                <span className="inline-block px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-[var(--primary-color)] dark:text-blue-300 text-[10px] font-bold">
                                  {product.badge_text}
                                </span>
                              </div>
                            )}
                            <div className="text-xs font-body font-semibold text-slate-500 dark:text-slate-400">
                              Giá:{' '}
                              <span className="text-[var(--primary-color)] dark:text-blue-400 font-bold">
                                {product.price_label || formatVnd(product.price)}
                              </span>
                            </div>
                            <div className="text-xs font-body font-bold">
                              {isServiceOrItem ? (
                                <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                                  <CheckCircle className="w-3.5 h-3.5" /> Đang nhận đơn ({product.sold_count}{' '}
                                  {product.type === 'service' ? 'đã làm' : 'đã bán'})
                                </span>
                              ) : isOutOfStock ? (
                                <span className="text-red-600 dark:text-red-400">
                                  Hết Hàng (Bán hết {product.sold_count})
                                </span>
                              ) : (
                                <span className="text-slate-600 dark:text-slate-300">
                                  Còn{' '}
                                  <span className="text-red-600 dark:text-red-400">
                                    {product.available_stock}
                                  </span>{' '}
                                  • Đã bán {product.sold_count}
                                </span>
                              )}
                            </div>
                          </div>

                          <Link
                            to={`/tai-khoan/${product.slug}`}
                            className="w-full py-2 px-3 rounded-xl text-white font-bold text-xs sm:text-sm product-btn-view flex items-center justify-center gap-1.5"
                          >
                            <span>XEM TẤT CẢ</span>
                            <ArrowRight className="w-4 h-4 arrow-shift transition-transform" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
