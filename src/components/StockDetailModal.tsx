import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Pencil, X } from 'lucide-react';
import { formatVnd } from '../lib/api';

export interface StockDetailItem {
  id: number;
  item_code: string;
  product_name?: string;
  account_type: string;
  price: number;
  seller_price?: number;
  seller_username?: string | null;
  preview_image: string;
  note: string;
  status: string;
  check_status?: string;
  check_message?: string;
  checked_at?: string | null;
  data_plain: string;
  created_at: string;
}

interface StockDetailModalProps {
  item: StockDetailItem | null;
  onClose: () => void;
  onEdit?: () => void;
  showCtvOriginalPrice?: boolean;
}

const CHECK_STATUS_META: Record<string, { label: string; badgeCls: string }> = {
  LIVE: { label: 'LIVE', badgeCls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  INVALID_AUTH: { label: 'SAI PASS / DIE', badgeCls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  BANNED: { label: 'BỊ BAN', badgeCls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  NO_PLAYER: { label: 'CHƯA TẠO NV', badgeCls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  RATE_LIMITED: { label: 'CHẶN 105/159', badgeCls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  ERROR: { label: 'LỖI CHECK', badgeCls: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300' },
};

/** Modal hiển thị đầy đủ thông tin một tài khoản trong kho khi người quản trị hoặc CTV bấm vào dòng bị rút gọn. */
export const StockDetailModal: React.FC<StockDetailModalProps> = ({
  item,
  onClose,
  onEdit,
  showCtvOriginalPrice = false,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [item?.id]);

  if (!item) return null;

  const checkMeta = (item.check_status && CHECK_STATUS_META[item.check_status]) || {
    label: 'Chưa check',
    badgeCls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  };
  const imgSrc = item.preview_image || '/art/demo-acc.jpg';

  function handleCopy() {
    if (!item?.data_plain) return;
    navigator.clipboard?.writeText(item.data_plain).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-2xl text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-nav font-extrabold text-base text-slate-900 dark:text-white">
                TÀI KHOẢN #{item.item_code}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                  item.status === 'available'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {item.status === 'available' ? 'Còn hàng' : 'Đã bán'}
              </span>
              <span className="px-2 py-0.5 rounded-full font-bold text-[10px] uppercase bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                {item.account_type}
              </span>
            </div>
            {item.product_name && (
              <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                Danh mục: <strong className="text-slate-700 dark:text-slate-200">{item.product_name}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Preview Image */}
        <div className="space-y-1.5">
          <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-700">
            <img
              src={imgSrc}
              alt={item.item_code}
              className="w-full max-h-64 object-contain mx-auto"
            />
          </div>
          <div className="flex justify-end">
            <a
              href={imgSrc}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
            >
              <ExternalLink className="w-3 h-3" /> Mở ảnh gốc
            </a>
          </div>
        </div>

        {/* Credentials */}
        <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-800 dark:text-emerald-300">Tài khoản | Mật khẩu</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] hover:bg-emerald-50 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
          <div className="font-mono text-sm font-bold text-emerald-900 dark:text-emerald-200 break-all select-all">
            {item.data_plain || '—'}
          </div>
        </div>

        {/* Price & Seller Metadata */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="text-[11px] text-slate-500">Giá bán web</div>
            <div className="text-sm font-extrabold text-blue-600 dark:text-blue-400 mt-0.5">
              {formatVnd(item.price)}
            </div>
          </div>
          {(showCtvOriginalPrice || item.seller_username) ? (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] text-slate-500">
                {item.seller_username ? `CTV: ${item.seller_username}` : 'Thực nhận CTV (Gốc)'}
              </div>
              <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatVnd(item.seller_price || Math.round(item.price / 1.1))}
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] text-slate-500">Ngày thêm vào kho</div>
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-1">
                {new Date(item.created_at).toLocaleString('vi-VN')}
              </div>
            </div>
          )}
        </div>

        {/* Fast Check Info */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-bold text-slate-600 dark:text-slate-300">Trạng thái Check nhanh (1001/1003)</span>
            <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${checkMeta.badgeCls}`}>
              {checkMeta.label}
            </span>
          </div>
          {item.check_message && (
            <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
              {item.check_message}
            </p>
          )}
          {item.checked_at && (
            <p className="text-[10px] text-slate-400">
              Kiểm tra lúc: {new Date(item.checked_at).toLocaleString('vi-VN')}
            </p>
          )}
        </div>

        {/* Full Note */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
          <div className="font-bold text-slate-600 dark:text-slate-300">Ghi chú hiển thị</div>
          <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
            {item.note || '—'}
          </p>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Đóng
          </button>
          {onEdit && item.status === 'available' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit();
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" /> Sửa tài khoản
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
