import React, { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch, formatVnd } from '../lib/api';
import { runChunkedFastCheck } from '../lib/fastCheckClient';
import { useApp } from '../context/AppContext';
import { Pagination } from './Pagination';

export interface InstallmentAccountDto {
  id: number;
  owner_id: number;
  owner_username: string;
  owner_role: string;
  data_plain: string;
  account_username: string;
  original_price: number;
  paid_amount: number;
  paid_percent: number;
  remaining_amount: number;
  buyer_name: string;
  buyer_contact: string;
  due_date: string;
  next_due_date: string;
  reminder_cycle: 'once' | 'weekly' | 'monthly';
  days_left: number;
  effective_status: 'paying' | 'due_soon' | 'overdue' | 'completed' | 'cancelled';
  status: 'paying' | 'completed' | 'overdue' | 'cancelled';
  note: string;
  check_status: string;
  check_message: string;
  checked_at: string | null;
  reminded_before_1d_date: string;
  reminded_due_date: string;
  last_reminder_error: string;
  created_at: string;
  updated_at: string;
}

interface InstallmentSummary {
  totalCount: number;
  payingCount: number;
  dueSoonCount: number;
  overdueCount: number;
  completedCount: number;
  totalPaidAmount: number;
  totalRemainingAmount: number;
}

interface InstallmentsPanelProps {
  role: 'admin' | 'ctv';
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

const CHECK_BADGE: Record<string, { label: string; cls: string }> = {
  LIVE: { label: 'LIVE', cls: 'bg-emerald-100 text-emerald-700' },
  INVALID_AUTH: { label: 'SAI PASS / DIE', cls: 'bg-rose-100 text-rose-700' },
  BANNED: { label: 'BỊ BAN', cls: 'bg-rose-100 text-rose-700' },
  NO_PLAYER: { label: 'CHƯA TẠO NV', cls: 'bg-amber-100 text-amber-800' },
  RATE_LIMITED: { label: 'CHẶN 105/159', cls: 'bg-amber-100 text-amber-800' },
  ERROR: { label: 'LỖI CHECK', cls: 'bg-red-100 text-red-700' },
};

function formatDateVi(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-');
  return y && m && d ? `${d}/${m}/${y}` : isoDate;
}

export const InstallmentsPanel: React.FC<InstallmentsPanelProps> = ({ role, pushToast }) => {
  const { user } = useApp();
  const apiBase = role === 'admin' ? '/api/admin/installments' : '/api/ctv/installments';

  const [items, setItems] = useState<InstallmentAccountDto[]>([]);
  const [summary, setSummary] = useState<InstallmentSummary>({
    totalCount: 0,
    payingCount: 0,
    dueSoonCount: 0,
    overdueCount: 0,
    completedCount: 0,
    totalPaidAmount: 0,
    totalRemainingAmount: 0,
  });
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState('');
  const [checkFilter, setCheckFilter] = useState('');
  const [search, setSearch] = useState('');
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tableTopRef = useRef<HTMLDivElement>(null);

  // Add Form State
  const [form, setForm] = useState({
    credentials: '',
    originalPrice: 0,
    paidAmount: 0,
    paidPercent: 0,
    buyerName: '',
    buyerContact: '',
    dueDate: '',
    reminderCycle: 'once' as 'once' | 'weekly' | 'monthly',
    note: '',
    status: 'paying' as 'paying' | 'completed' | 'overdue' | 'cancelled',
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  // Detail / Edit Modals
  const [viewing, setViewing] = useState<InstallmentAccountDto | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<{
    id: number;
    credentials: string;
    originalPrice: number;
    paidAmount: number;
    paidPercent: number;
    buyerName: string;
    buyerContact: string;
    dueDate: string;
    reminderCycle: 'once' | 'weekly' | 'monthly';
    note: string;
    status: 'paying' | 'completed' | 'overdue' | 'cancelled';
  } | null>(null);

  // Fast Check
  const [checkingIds, setCheckingIds] = useState<Record<number, boolean>>({});
  const [batchChecking, setBatchChecking] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ checked: number; total: number; live: number } | null>(null);
  const stopBatchRef = useRef(false);

  async function fetchList(opts?: {
    page?: number;
    status?: string;
    checkStatus?: string;
    q?: string;
  }) {
    const p = opts?.page ?? page;
    const st = opts?.status !== undefined ? opts.status : statusFilter;
    const cs = opts?.checkStatus !== undefined ? opts.checkStatus : checkFilter;
    const q = opts?.q !== undefined ? opts.q : search;

    const params = new URLSearchParams();
    params.set('page', String(p));
    params.set('limit', '20');
    if (st) params.set('status', st);
    if (cs) params.set('checkStatus', cs);
    if (q.trim()) params.set('q', q.trim());

    setLoading(true);
    try {
      const res = await apiFetch<{
        items: InstallmentAccountDto[];
        total: number;
        page: number;
        totalPages: number;
        summary: InstallmentSummary;
      }>(`${apiBase}?${params.toString()}`);
      setItems(res.items);
      setTotal(res.total);
      setPage(res.page);
      setTotalPages(res.totalPages);
      if (res.summary) setSummary(res.summary);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Không tải được danh sách acc góp.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchList({ page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  function resetAddForm() {
    setForm({
      credentials: '',
      originalPrice: 0,
      paidAmount: 0,
      paidPercent: 0,
      buyerName: '',
      buyerContact: '',
      dueDate: '',
      reminderCycle: 'once',
      note: '',
      status: 'paying',
    });
  }

  function handleOriginalPriceChange(val: number, isEdit = false) {
    const orig = Math.max(0, Math.round(val) || 0);
    if (!isEdit) {
      setForm((prev) => {
        const paid = Math.min(prev.paidAmount, orig);
        const pct = orig > 0 ? Number(((paid / orig) * 100).toFixed(2)) : prev.paidPercent;
        return { ...prev, originalPrice: orig, paidAmount: paid, paidPercent: pct };
      });
    } else if (editing) {
      const paid = Math.min(editing.paidAmount, orig);
      const pct = orig > 0 ? Number(((paid / orig) * 100).toFixed(2)) : editing.paidPercent;
      setEditing({ ...editing, originalPrice: orig, paidAmount: paid, paidPercent: pct });
    }
  }

  function handlePaidAmountChange(val: number, isEdit = false) {
    const raw = Math.max(0, Math.round(val) || 0);
    if (!isEdit) {
      setForm((prev) => {
        const paid = prev.originalPrice > 0 ? Math.min(raw, prev.originalPrice) : raw;
        const pct = prev.originalPrice > 0 ? Number(((paid / prev.originalPrice) * 100).toFixed(2)) : prev.paidPercent;
        return { ...prev, paidAmount: paid, paidPercent: pct };
      });
    } else if (editing) {
      const paid = editing.originalPrice > 0 ? Math.min(raw, editing.originalPrice) : raw;
      const pct = editing.originalPrice > 0 ? Number(((paid / editing.originalPrice) * 100).toFixed(2)) : editing.paidPercent;
      setEditing({ ...editing, paidAmount: paid, paidPercent: pct });
    }
  }

  function handlePaidPercentChange(val: number, isEdit = false) {
    const pct = Math.min(100, Math.max(0, Number(val) || 0));
    if (!isEdit) {
      setForm((prev) => ({
        ...prev,
        paidPercent: pct,
        paidAmount: prev.originalPrice > 0 ? Math.round((prev.originalPrice * pct) / 100) : prev.paidAmount,
      }));
    } else if (editing) {
      setEditing({
        ...editing,
        paidPercent: pct,
        paidAmount: editing.originalPrice > 0 ? Math.round((editing.originalPrice * pct) / 100) : editing.paidAmount,
      });
    }
  }

  function copyCreds(id: number, text: string) {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    });
  }

  const formRemaining = Math.max(0, (form.originalPrice || 0) - (form.paidAmount || 0));

  return (
    <div className="space-y-5">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="text-xs text-slate-500">Đang góp / Chưa xong</div>
          <div className="text-xl font-extrabold text-blue-600 mt-1">{summary.payingCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Tổng đã thu: {formatVnd(summary.totalPaidAmount)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-amber-200 dark:border-amber-800/60 shadow-sm">
          <div className="text-xs text-slate-500">Sắp đến hạn (trước 1 ngày / hôm nay)</div>
          <div className="text-xl font-extrabold text-amber-600 mt-1">{summary.dueSoonCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Tự động gửi mail nhắc shop</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-rose-200 dark:border-rose-800/60 shadow-sm">
          <div className="text-xs text-slate-500">Quá hạn góp</div>
          <div className="text-xl font-extrabold text-rose-600 mt-1">{summary.overdueCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Hoàn tất: {summary.completedCount} acc</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="text-xs text-slate-500">Tổng tiền còn phải thu</div>
          <div className="text-xl font-extrabold text-emerald-600 mt-1">
            {formatVnd(summary.totalRemainingAmount)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Tổng bản ghi: {summary.totalCount}</div>
        </div>
      </div>

      {/* Add Installment Account Form */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-nav font-bold text-sm uppercase text-blue-600 flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> THÊM TÀI KHOẢN ĐANG GÓP
          </h3>
          <span className="text-[11px] text-slate-400">
            Hệ thống tự động gửi email nhắc trước 1 ngày & đúng ngày hạn (theo kỳ hạn / hàng tuần / hàng tháng) về:{' '}
            <strong className="text-slate-600 dark:text-slate-200">{user?.email || 'Chưa cập nhật email'}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="lg:col-span-2">
            <label className="block font-bold mb-1">Tài khoản|Mật khẩu</label>
            <input
              type="text"
              value={form.credentials}
              onChange={(e) => setForm({ ...form, credentials: e.target.value })}
              placeholder="taikhoan|matkhau"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Người mua</label>
            <input
              type="text"
              value={form.buyerName}
              onChange={(e) => setForm({ ...form, buyerName: e.target.value })}
              placeholder="Tên khách góp..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Liên hệ (Zalo / FB / SĐT)</label>
            <input
              type="text"
              value={form.buyerContact}
              onChange={(e) => setForm({ ...form, buyerContact: e.target.value })}
              placeholder="09xx... hoặc link Zalo/FB"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Giá gốc (VNĐ)</label>
            <input
              type="number"
              min={1000}
              value={form.originalPrice || ''}
              onChange={(e) => handleOriginalPriceChange(Number(e.target.value))}
              placeholder="Ví dụ: 2000000"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Số tiền đã góp (VNĐ)</label>
            <input
              type="number"
              min={0}
              value={form.paidAmount || ''}
              onChange={(e) => handlePaidAmountChange(Number(e.target.value))}
              placeholder="Ví dụ: 1000000"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Tỉ lệ đã góp (%)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={form.paidPercent || ''}
                onChange={(e) => handlePaidPercentChange(Number(e.target.value))}
                placeholder="50"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <span className="font-bold text-emerald-600 whitespace-nowrap text-[11px]">
                Còn: {formatVnd(formRemaining)}
              </span>
            </div>
          </div>

          <div>
            <label className="block font-bold mb-1">Hạn góp (Ngày/Tháng/Năm)</label>
            <input
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Kiểu nhắc hẹn mail</label>
            <select
              value={form.reminderCycle}
              onChange={(e) => setForm({ ...form, reminderCycle: e.target.value as typeof form.reminderCycle })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
            >
              <option value="once">1 lần theo ngày hạn</option>
              <option value="weekly">Nhắc hẹn hàng tuần</option>
              <option value="monthly">Nhắc hẹn hàng tháng</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block font-bold mb-1">Ghi chú</label>
            <input
              type="text"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Thông tin cam kết, đã đổi thông tin gì, lịch trả..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Trạng thái</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
            >
              <option value="paying">Đang góp</option>
              <option value="completed">Đã góp đủ</option>
              <option value="overdue">Quá hạn</option>
              <option value="cancelled">Đã hủy</option>
            </select>
          </div>
        </div>

        {notice && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-between gap-2">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                const res = await apiFetch<{ id: number }>(apiBase, {
                  method: 'POST',
                  body: JSON.stringify(form),
                });
                const msg = `Đã thêm acc trả góp #${res.id} thành công và reset biểu mẫu!`;
                resetAddForm();
                setNotice(msg);
                pushToast('success', msg);
                await fetchList({ page: 1 });
              } catch (err) {
                pushToast('error', err instanceof Error ? err.message : 'Lỗi thêm acc trả góp.');
              } finally {
                setSaving(false);
              }
            }}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'ĐANG LƯU...' : 'LƯU ACC TRẢ GÓP'}
          </button>
        </div>
      </div>

      {/* Filters + Batch Fast Check + Reminder Trigger */}
      <div
        ref={tableTopRef}
        className="scroll-mt-4 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                const val = e.target.value;
                setStatusFilter(val);
                setPage(1);
                fetchList({ status: val, page: 1 });
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
            >
              <option value="">Tất cả trạng thái góp</option>
              <option value="paying">Đang góp</option>
              <option value="due_soon">Sắp đến hạn (≤ 1 ngày)</option>
              <option value="overdue">Quá hạn</option>
              <option value="completed">Đã góp đủ</option>
              <option value="cancelled">Đã hủy</option>
            </select>

            <select
              value={checkFilter}
              onChange={(e) => {
                const val = e.target.value;
                setCheckFilter(val);
                setPage(1);
                fetchList({ checkStatus: val, page: 1 });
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
              value={search}
              onChange={(e) => {
                const val = e.target.value;
                setSearch(val);
                if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                searchDebounceRef.current = setTimeout(() => {
                  setPage(1);
                  fetchList({ q: val, page: 1 });
                }, 350);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                  setPage(1);
                  fetchList({ q: search, page: 1 });
                }
              }}
              placeholder="Tìm TK|MK, người mua, ghi chú..."
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 w-52"
            />

            <button
              type="button"
              onClick={() => {
                if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                setPage(1);
                fetchList({ q: search, page: 1 });
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-bold cursor-pointer inline-flex items-center gap-1"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Tìm
            </button>

            {(statusFilter || checkFilter || search) && (
              <button
                type="button"
                onClick={() => {
                  if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                  setStatusFilter('');
                  setCheckFilter('');
                  setSearch('');
                  setPage(1);
                  fetchList({ status: '', checkStatus: '', q: '', page: 1 });
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Xóa lọc
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={batchChecking || total === 0}
              onClick={async () => {
                stopBatchRef.current = false;
                setBatchChecking(true);
                setBatchProgress(null);
                try {
                  const params = new URLSearchParams();
                  if (statusFilter) params.set('status', statusFilter);
                  if (checkFilter) params.set('checkStatus', checkFilter);
                  if (search.trim()) params.set('q', search.trim());
                  const res = await runChunkedFastCheck({
                    idsEndpoint: `${apiBase}/available-ids?${params.toString()}`,
                    batchEndpoint: `${apiBase}/check-batch`,
                    delayMs: 2000,
                    chunkSize: 10,
                    shouldStop: () => stopBatchRef.current,
                    onProgress: ({ checkedCount, totalTarget, liveCount, chunkResults }) => {
                      setBatchProgress({ checked: checkedCount, total: totalTarget, live: liveCount });
                      if (chunkResults.length > 0) {
                        const nowIso = new Date().toISOString();
                        const map = new Map(chunkResults.map((r) => [r.id, r]));
                        setItems((prev) =>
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

                  if (res.totalTarget === 0) {
                    pushToast('info', 'Không có acc trả góp nào khớp điều kiện để check.');
                  } else if (res.stoppedEarly) {
                    pushToast(
                      'info',
                      `Đã dừng sớm (${res.checkedCount}/${res.totalTarget} acc, LIVE: ${res.liveCount}): ${res.stopReason}`
                    );
                  } else if (res.cancelled) {
                    pushToast(
                      'info',
                      `Đã dừng thủ công tại ${res.checkedCount}/${res.totalTarget} acc (LIVE: ${res.liveCount}).`
                    );
                  } else {
                    pushToast(
                      'success',
                      `Check xong toàn bộ ${res.checkedCount}/${res.totalTarget} acc góp (LIVE: ${res.liveCount})`
                    );
                  }
                  await fetchList();
                } catch (err) {
                  pushToast('error', err instanceof Error ? err.message : 'Lỗi khi check hàng loạt acc góp.');
                } finally {
                  setBatchChecking(false);
                  setBatchProgress(null);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {batchChecking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              {batchChecking
                ? batchProgress
                  ? `Đang check ${batchProgress.checked}/${batchProgress.total} (LIVE: ${batchProgress.live})...`
                  : 'Đang tải danh sách...'
                : 'Check nhanh toàn bộ kho góp (delay 2s)'}
            </button>

            {batchChecking && (
              <button
                type="button"
                onClick={() => {
                  stopBatchRef.current = true;
                  pushToast('info', 'Đang dừng sau lượt acc hiện tại...');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
              >
                Dừng check
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div
          className={`overflow-x-auto transition-opacity duration-150 ${
            loading ? 'opacity-55 pointer-events-none' : 'opacity-100'
          }`}
        >
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5 whitespace-nowrap">Tài khoản|Mật khẩu</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Người mua</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Giá gốc</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Số tiền góp (%)</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Hạn góp</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Check nhanh</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Ghi chú</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Trạng thái</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => {
                const isChecking = Boolean(checkingIds[item.id]);
                const cb = CHECK_BADGE[item.check_status] || {
                  label: 'Chưa check',
                  cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                };
                const dueBadge =
                  item.status === 'completed' || item.status === 'cancelled'
                    ? null
                    : item.days_left < 0
                    ? { text: `Quá ${Math.abs(item.days_left)} ngày`, cls: 'bg-rose-100 text-rose-700' }
                    : item.days_left === 0
                    ? { text: 'Đến hạn hôm nay', cls: 'bg-rose-100 text-rose-700' }
                    : item.days_left === 1
                    ? { text: 'Còn 1 ngày', cls: 'bg-amber-100 text-amber-800' }
                    : { text: `Còn ${item.days_left} ngày`, cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' };

                const statusBadge =
                  item.status === 'completed'
                    ? { text: 'Đã góp đủ', cls: 'bg-emerald-100 text-emerald-700' }
                    : item.status === 'cancelled'
                    ? { text: 'Đã hủy', cls: 'bg-slate-200 text-slate-600' }
                    : item.effective_status === 'overdue'
                    ? { text: 'Quá hạn', cls: 'bg-rose-100 text-rose-700' }
                    : item.effective_status === 'due_soon'
                    ? { text: 'Sắp đến hạn', cls: 'bg-amber-100 text-amber-800' }
                    : { text: 'Đang góp', cls: 'bg-blue-100 text-blue-700' };

                return (
                  <tr key={item.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-3 py-2.5 align-middle max-w-[180px]">
                      <button
                        type="button"
                        onClick={() => setViewing(item)}
                        title="Bấm để xem đầy đủ tài khoản|mật khẩu"
                        className="block w-full text-left font-mono text-emerald-700 dark:text-emerald-300 font-semibold truncate hover:underline cursor-pointer"
                      >
                        {item.data_plain}
                      </button>
                    </td>

                    <td className="px-3 py-2.5 align-middle max-w-[140px]">
                      <button
                        type="button"
                        onClick={() => setViewing(item)}
                        className="block w-full text-left cursor-pointer group"
                        title="Bấm để xem chi tiết người mua"
                      >
                        <div className="font-bold truncate group-hover:text-blue-600">{item.buyer_name}</div>
                        {item.buyer_contact && (
                          <div className="text-[10px] text-slate-400 truncate">{item.buyer_contact}</div>
                        )}
                      </button>
                    </td>

                    <td className="px-3 py-2.5 align-middle font-bold whitespace-nowrap text-slate-700 dark:text-slate-200">
                      {formatVnd(item.original_price)}
                    </td>

                    <td className="px-3 py-2.5 align-middle whitespace-nowrap">
                      <div className="font-bold text-emerald-600">
                        {formatVnd(item.paid_amount)}{' '}
                        <span className="text-[10px] text-blue-600">({item.paid_percent}%)</span>
                      </div>
                      <div className="text-[10px] text-rose-500 font-semibold">
                        Còn: {formatVnd(item.remaining_amount)}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 align-middle whitespace-nowrap">
                      {(() => {
                        const targetDue = item.next_due_date || item.due_date;
                        const cycleBadge =
                          item.reminder_cycle === 'weekly'
                            ? 'Hàng tuần'
                            : item.reminder_cycle === 'monthly'
                            ? 'Hàng tháng'
                            : '';
                        return (
                          <>
                            <div className="font-bold">{formatDateVi(targetDue)}</div>
                            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                              {dueBadge && (
                                <span className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${dueBadge.cls}`}>
                                  {dueBadge.text}
                                </span>
                              )}
                              {cycleBadge && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300 font-bold text-[10px]">
                                  {cycleBadge}
                                </span>
                              )}
                              {(item.reminded_before_1d_date === targetDue || item.reminded_due_date === targetDue) && (
                                <span
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-[10px] font-bold"
                                  title="Đã gửi email nhắc hạn"
                                >
                                  <BellRing className="w-2.5 h-2.5" />
                                  {item.reminded_due_date === targetDue ? 'Đã nhắc hạn' : 'Nhắc -1d'}
                                </span>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </td>

                    <td className="px-3 py-2.5 align-middle max-w-[170px]">
                      <span className={`inline-block px-2 py-0.5 rounded-full font-bold text-[10px] whitespace-nowrap ${cb.cls}`}>
                        {cb.label}
                      </span>
                      {item.check_message && (
                        <button
                          type="button"
                          onClick={() => setViewing(item)}
                          className="block w-full text-left text-[10px] text-slate-500 truncate mt-0.5 hover:text-blue-600 cursor-pointer"
                          title="Bấm để xem chi tiết"
                        >
                          {item.check_message}
                        </button>
                      )}
                    </td>

                    <td className="px-3 py-2.5 align-middle max-w-[160px]">
                      <button
                        type="button"
                        onClick={() => setViewing(item)}
                        className="block w-full text-left truncate text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
                        title="Bấm để xem ghi chú đầy đủ"
                      >
                        {item.note || '—'}
                      </button>
                    </td>

                    <td className="px-3 py-2.5 align-middle whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${statusBadge.cls}`}>
                        {statusBadge.text}
                      </span>
                    </td>

                    <td className="px-3 py-2.5 align-middle whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewing(item)}
                          className="text-slate-500 hover:text-blue-600 cursor-pointer"
                          title="Xem chi tiết"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {item.status !== 'cancelled' && (
                          <button
                            type="button"
                            disabled={isChecking || batchChecking}
                            onClick={async () => {
                              setCheckingIds((prev) => ({ ...prev, [item.id]: true }));
                              try {
                                const res = await apiFetch<{
                                  check_status: string;
                                  check_message: string;
                                  checked_at: string;
                                }>(`${apiBase}/${item.id}/check`, { method: 'POST' });
                                setItems((prev) =>
                                  prev.map((row) =>
                                    row.id === item.id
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
                                  `${item.account_username}: ${res.check_message}`
                                );
                              } catch (err) {
                                pushToast('error', err instanceof Error ? err.message : 'Lỗi check nhanh acc.');
                              } finally {
                                setCheckingIds((prev) => {
                                  const next = { ...prev };
                                  delete next[item.id];
                                  return next;
                                });
                              }
                            }}
                            className="text-amber-600 hover:text-amber-700 cursor-pointer disabled:opacity-50"
                            title="Check nhanh 1001/1003"
                          >
                            {isChecking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                          </button>
                        )}
                        {item.status !== 'completed' && item.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`${apiBase}/${item.id}/complete`, { method: 'PATCH' });
                              pushToast('success', `Đã đánh dấu hoàn tất góp cho ${item.account_username}!`);
                              fetchList();
                            }}
                            className="text-emerald-600 hover:text-emerald-700 cursor-pointer"
                            title="Đánh dấu đã góp đủ 100%"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              id: item.id,
                              credentials: item.data_plain,
                              originalPrice: item.original_price,
                              paidAmount: item.paid_amount,
                              paidPercent: item.paid_percent,
                              buyerName: item.buyer_name,
                              buyerContact: item.buyer_contact,
                              dueDate: item.due_date,
                              reminderCycle: item.reminder_cycle || 'once',
                              note: item.note,
                              status: item.status,
                            })
                          }
                          className="text-blue-600 cursor-pointer"
                          title="Sửa acc góp"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`${apiBase}/${item.id}`, { method: 'DELETE' });
                            pushToast('info', `Đã xóa acc góp #${item.id}`);
                            fetchList();
                          }}
                          className="text-red-500 cursor-pointer"
                          title="Xóa"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {items.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Chưa có tài khoản trả góp nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={total}
          onPageChange={(p) => {
            fetchList({ page: p });
            tableTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      </div>

      {/* View Detail Modal */}
      {viewing && (
        <div
          className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4"
          onClick={() => setViewing(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-2xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-nav font-extrabold text-base">
                CHI TIẾT ACC GÓP #{viewing.id} ({viewing.account_username})
              </h3>
              <button type="button" onClick={() => setViewing(null)} className="p-1 cursor-pointer text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-800 dark:text-emerald-300">Tài khoản | Mật khẩu</span>
                <button
                  type="button"
                  onClick={() => copyCreds(viewing.id, viewing.data_plain)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-slate-800 border border-emerald-300 text-emerald-700 font-bold text-[11px] cursor-pointer"
                >
                  {copiedId === viewing.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedId === viewing.id ? 'Đã chép' : 'Sao chép'}
                </button>
              </div>
              <div className="font-mono text-sm font-bold break-all select-all text-emerald-900 dark:text-emerald-200">
                {viewing.data_plain}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Người mua</div>
                <div className="font-bold mt-0.5">{viewing.buyer_name}</div>
                {viewing.buyer_contact && <div className="text-[11px] text-slate-400">{viewing.buyer_contact}</div>}
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Hạn góp</div>
                <div className="font-bold mt-0.5">
                  {formatDateVi(viewing.next_due_date || viewing.due_date)}
                  {viewing.reminder_cycle === 'weekly'
                    ? ' (Hàng tuần)'
                    : viewing.reminder_cycle === 'monthly'
                    ? ' (Hàng tháng)'
                    : ''}
                </div>
                <div className="text-[11px] text-amber-600 font-semibold">
                  {viewing.days_left < 0
                    ? `Quá hạn ${Math.abs(viewing.days_left)} ngày`
                    : viewing.days_left === 0
                    ? 'Hôm nay là hạn'
                    : `Còn ${viewing.days_left} ngày`}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Giá gốc</div>
                <div className="font-extrabold text-sm text-slate-800 dark:text-white mt-0.5">
                  {formatVnd(viewing.original_price)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Đã góp ({viewing.paid_percent}%)</div>
                <div className="font-extrabold text-sm text-emerald-600 mt-0.5">
                  {formatVnd(viewing.paid_amount)}
                </div>
                <div className="text-[11px] text-rose-500 font-bold">
                  Còn lại: {formatVnd(viewing.remaining_amount)}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 space-y-1">
              <div className="font-bold text-slate-600 dark:text-slate-300">Ghi chú đầy đủ</div>
              <p className="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200">
                {viewing.note || '—'}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 space-y-1">
              <div className="font-bold text-slate-600 dark:text-slate-300">Check nhanh & Lịch sử nhắc mail</div>
              <p className="text-slate-600 dark:text-slate-300">
                Check: <strong>{viewing.check_status || 'Chưa check'}</strong>{' '}
                {viewing.check_message && `— ${viewing.check_message}`}
              </p>
              <p className="text-[11px] text-slate-400">
                Nhắc trước 1 ngày: {viewing.reminded_before_1d_date === (viewing.next_due_date || viewing.due_date) ? 'Đã gửi' : 'Chưa gửi'} •
                Nhắc đúng ngày hạn: {viewing.reminded_due_date === (viewing.next_due_date || viewing.due_date) ? 'Đã gửi' : 'Chưa gửi'}
              </p>
              {viewing.last_reminder_error && (
                <p className="text-[11px] text-rose-500">Lỗi mail gần nhất: {viewing.last_reminder_error}</p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => {
                  const cur = viewing;
                  setViewing(null);
                  setEditing({
                    id: cur.id,
                    credentials: cur.data_plain,
                    originalPrice: cur.original_price,
                    paidAmount: cur.paid_amount,
                    paidPercent: cur.paid_percent,
                    buyerName: cur.buyer_name,
                    buyerContact: cur.buyer_contact,
                    dueDate: cur.due_date,
                    reminderCycle: cur.reminder_cycle || 'once',
                    note: cur.note,
                    status: cur.status,
                  });
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold cursor-pointer"
              >
                Sửa acc góp
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 swal2-backdrop flex items-center justify-center p-4"
          onClick={() => setEditing(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-3 border border-slate-200 dark:border-slate-700 shadow-2xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-nav font-bold text-base">CHỈNH SỬA ACC GÓP #{editing.id}</h3>

            <div>
              <label className="block font-bold mb-1">Tài khoản|Mật khẩu</label>
              <input
                type="text"
                value={editing.credentials}
                onChange={(e) => setEditing({ ...editing, credentials: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Người mua</label>
                <input
                  type="text"
                  value={editing.buyerName}
                  onChange={(e) => setEditing({ ...editing, buyerName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Liên hệ</label>
                <input
                  type="text"
                  value={editing.buyerContact}
                  onChange={(e) => setEditing({ ...editing, buyerContact: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Giá gốc (VNĐ)</label>
                <input
                  type="number"
                  value={editing.originalPrice || ''}
                  onChange={(e) => handleOriginalPriceChange(Number(e.target.value), true)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Đã góp (VNĐ)</label>
                <input
                  type="number"
                  value={editing.paidAmount || ''}
                  onChange={(e) => handlePaidAmountChange(Number(e.target.value), true)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Tỉ lệ góp (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={editing.paidPercent || ''}
                  onChange={(e) => handlePaidPercentChange(Number(e.target.value), true)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Hạn góp</label>
                <input
                  type="date"
                  value={editing.dueDate}
                  onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Kiểu nhắc hẹn mail</label>
                <select
                  value={editing.reminderCycle}
                  onChange={(e) =>
                    setEditing({ ...editing, reminderCycle: e.target.value as typeof editing.reminderCycle })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  <option value="once">1 lần theo ngày hạn</option>
                  <option value="weekly">Nhắc hẹn hàng tuần</option>
                  <option value="monthly">Nhắc hẹn hàng tháng</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Trạng thái</label>
                <select
                  value={editing.status}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value as typeof editing.status })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="paying">Đang góp</option>
                  <option value="completed">Đã góp đủ</option>
                  <option value="overdue">Quá hạn</option>
                  <option value="cancelled">Đã hủy</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Ghi chú</label>
              <textarea
                rows={3}
                value={editing.note}
                onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch(`${apiBase}/${editing.id}`, {
                      method: 'PUT',
                      body: JSON.stringify(editing),
                    });
                    setEditing(null);
                    pushToast('success', 'Đã cập nhật thông tin acc góp!');
                    fetchList();
                  } catch (err) {
                    pushToast('error', err instanceof Error ? err.message : 'Lỗi cập nhật acc góp.');
                  }
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold cursor-pointer"
              >
                Lưu thay đổi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
