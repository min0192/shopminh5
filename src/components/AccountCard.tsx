import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CreditCard, ShoppingCart } from 'lucide-react';
import { formatVnd } from '../lib/api';
import { LazyImage } from './LazyImage';

export interface AccountCardData {
  id: number;
  item_code: string;
  account_type: 'reg' | 'log' | 'tui_mu' | string;
  label: string;
  rank_info: string;
  skins_count: number;
  champions_count: number;
  price: number;
  preview_image: string;
  note: string;
  product_slug?: string;
}

const BADGE_PALETTE = [
  'bg-emerald-900 text-white',
  'bg-teal-600 text-white',
  'bg-amber-500 text-white',
  'bg-rose-600 text-white',
  'bg-purple-700 text-white',
  'bg-indigo-700 text-white',
];

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  reg: 'REG',
  log: 'LOG',
  tui_mu: 'TÚI MÙ',
};

export const AccountCard: React.FC<{
  item: AccountCardData;
  productSlug: string;
  colorSeed?: number;
}> = ({ item, productSlug, colorSeed = 0 }) => {
  const detailUrl = `/tai-khoan/${productSlug}/${item.id}`;
  const notes = (item.note || 'Thông tin Đổi được Mật khẩu và số điện thoại')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 overflow-hidden flex flex-col font-body">
      {/* Top Preview Image with MS: code ribbon */}
      <Link to={detailUrl} className="relative block group overflow-hidden">
        <LazyImage
          src={item.preview_image || '/art/demo-acc.jpg'}
          alt={item.label}
          fit="contain"
          className="aspect-[3/2] w-full !bg-slate-950 group-hover:scale-[1.02] transition-transform duration-300"
        />
        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-slate-950/80 text-amber-300 text-[10px] font-bold uppercase tracking-wider">
          {ACCOUNT_TYPE_LABELS[item.account_type] || item.account_type}
        </span>
        <span
          className="absolute top-2 right-0 px-2.5 py-1 rounded-l-md text-white text-xs font-extrabold shadow-md"
          style={{ background: 'linear-gradient(90deg, #ec4899, #db2777)' }}
        >
          MS: {item.item_code}
        </span>
      </Link>

      {/* Colorful Highlight Pills (Image 2 style) */}
      <div className="p-2.5 flex-1 flex flex-col justify-between gap-3">
        <div className="grid grid-cols-2 gap-1.5">
          {notes.map((text, idx) => {
            const colorCls = BADGE_PALETTE[(item.id + idx + colorSeed) % BADGE_PALETTE.length];
            const isFullWidth = notes.length % 2 === 1 && idx === notes.length - 1;
            return (
              <div
                key={idx}
                className={`${colorCls} ${
                  isFullWidth ? 'col-span-2' : ''
                } rounded-lg px-2 py-1.5 text-[11px] font-semibold leading-snug flex items-start gap-1`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-95" />
                <span className="line-clamp-3">{text}</span>
              </div>
            );
          })}
        </div>

        {/* Bottom Price + Chi Tiết Button */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-slate-900 dark:text-white font-extrabold text-sm sm:text-base whitespace-nowrap">
            <CreditCard className="w-4 h-4 text-slate-500 shrink-0" />
            <span>{formatVnd(item.price)}</span>
          </div>
          <Link
            to={detailUrl}
            className="px-3.5 py-2 rounded-lg bg-[#0944f6] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition shrink-0"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Chi Tiết</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
