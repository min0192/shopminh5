import { db } from './db.ts';
import { isEmailConfigured, sendInstallmentReminderEmail } from './mailer.ts';
import { decryptSensitive, encryptSensitive } from './security.ts';

let tableReady = false;

export async function ensureInstallmentsTable(): Promise<void> {
  if (tableReady) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS installment_accounts (
      id SERIAL PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      data_enc TEXT NOT NULL,
      original_price INTEGER NOT NULL DEFAULT 0,
      paid_amount INTEGER NOT NULL DEFAULT 0,
      paid_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
      buyer_name TEXT NOT NULL DEFAULT '',
      buyer_contact TEXT NOT NULL DEFAULT '',
      due_date DATE NOT NULL,
      reminder_cycle TEXT NOT NULL DEFAULT 'once' CHECK (reminder_cycle IN ('once', 'weekly', 'monthly')),
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'paying' CHECK (status IN ('paying', 'completed', 'overdue', 'cancelled')),
      check_status TEXT NOT NULL DEFAULT '',
      check_message TEXT NOT NULL DEFAULT '',
      checked_at TIMESTAMPTZ,
      reminded_before_1d_date DATE,
      reminded_due_date DATE,
      last_reminder_error TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`ALTER TABLE installment_accounts ADD COLUMN IF NOT EXISTS reminder_cycle TEXT NOT NULL DEFAULT 'once'`);
  tableReady = true;
}

export type ReminderCycle = 'once' | 'weekly' | 'monthly';

export function normalizeReminderCycle(val: unknown): ReminderCycle {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'weekly' || s === 'monthly') return s;
  return 'once';
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + deltaDays * 86400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function addMonthsClampedIso(year: number, month1To12: number, targetDay: number, monthOffset: number): string {
  const totalMonths = year * 12 + (month1To12 - 1) + monthOffset;
  const ny = Math.floor(totalMonths / 12);
  const nm = (totalMonths % 12) + 1;
  const maxDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const nd = Math.min(targetDay, maxDay);
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

/** Tính ngày đến hạn kỳ hiện tại/tiếp theo dựa theo ngày gốc và chu kỳ nhắc hẹn (1 lần / hàng tuần / hàng tháng). */
export function resolveEffectiveDueDate(anchorDate: string, cycle: ReminderCycle, todayVn: string): string {
  if (!anchorDate || cycle === 'once' || todayVn <= anchorDate) {
    return anchorDate;
  }
  if (cycle === 'weekly') {
    const diffDays = Math.round((Date.parse(`${todayVn}T00:00:00Z`) - Date.parse(`${anchorDate}T00:00:00Z`)) / 86400_000);
    const weeksPassed = Math.ceil(diffDays / 7);
    return addDaysIso(anchorDate, weeksPassed * 7);
  }
  // monthly
  const [ay, am, ad] = anchorDate.split('-').map(Number);
  const [ty, tm] = todayVn.split('-').map(Number);
  const baseOffset = Math.max(0, (ty - ay) * 12 + (tm - am));
  const candidate = addMonthsClampedIso(ay, am, ad, baseOffset);
  return candidate >= todayVn ? candidate : addMonthsClampedIso(ay, am, ad, baseOffset + 1);
}

/** Trả về ngày hôm nay và ngày mai theo múi giờ Việt Nam (UTC+7) dạng YYYY-MM-DD. */
export function getVnDates(): { todayVn: string; tomorrowVn: string } {
  const vnNowMs = Date.now() + 7 * 3600 * 1000;
  const todayVn = new Date(vnNowMs).toISOString().slice(0, 10);
  const tomorrowVn = new Date(vnNowMs + 24 * 3600 * 1000).toISOString().slice(0, 10);
  return { todayVn, tomorrowVn };
}

function normalizeDateStr(val: unknown): string {
  if (!val) return '';
  if (val instanceof Date) {
    // Convert Date to UTC YYYY-MM-DD (PG DATE comes back at midnight UTC or local)
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val).trim();
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function computePaidFields(originalPriceRaw: number, paidAmountRaw?: number, paidPercentRaw?: number) {
  const originalPrice = Math.max(0, Math.round(Number(originalPriceRaw) || 0));
  let paidAmount = Math.max(0, Math.round(Number(paidAmountRaw) || 0));
  let paidPercent = Number(paidPercentRaw);

  if ((!Number.isFinite(paidAmountRaw) || paidAmount === 0) && Number.isFinite(paidPercent) && paidPercent > 0 && originalPrice > 0) {
    paidAmount = Math.round((originalPrice * Math.min(100, Math.max(0, paidPercent))) / 100);
  }
  if (originalPrice > 0) {
    paidAmount = Math.min(paidAmount, originalPrice);
    paidPercent = Number(((paidAmount / originalPrice) * 100).toFixed(2));
  } else {
    paidPercent = Number.isFinite(paidPercent) ? Math.min(100, Math.max(0, Number(paidPercent.toFixed(2)))) : 0;
  }

  return {
    originalPrice,
    paidAmount,
    paidPercent,
    remainingAmount: Math.max(0, originalPrice - paidAmount),
  };
}

export interface InstallmentRowDto {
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
  reminder_cycle: ReminderCycle;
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

function hydrateRow(row: Record<string, unknown>, todayVn: string): InstallmentRowDto {
  const dataPlain = decryptSensitive(String(row.data_enc || ''));
  const accountUsername = dataPlain.split('|')[0]?.trim() || dataPlain;
  const originalPrice = Number(row.original_price || 0);
  const paidAmount = Number(row.paid_amount || 0);
  const paidPercent = Number(row.paid_percent || 0);
  const remainingAmount = Math.max(0, originalPrice - paidAmount);
  const dueDate = normalizeDateStr(row.due_date_str || row.due_date);
  const reminderCycle = normalizeReminderCycle(row.reminder_cycle);
  const rawStatus = String(row.status || 'paying') as InstallmentRowDto['status'];
  const nextDueDate = rawStatus === 'paying' ? resolveEffectiveDueDate(dueDate, reminderCycle, todayVn) : dueDate;

  const todayMs = Date.parse(`${todayVn}T00:00:00Z`);
  const dueMs = nextDueDate ? Date.parse(`${nextDueDate}T00:00:00Z`) : todayMs;
  const daysLeft = Math.round((dueMs - todayMs) / (24 * 3600 * 1000));

  let effectiveStatus: InstallmentRowDto['effective_status'] = rawStatus;
  if (rawStatus === 'paying' || rawStatus === 'overdue') {
    if (daysLeft < 0 || rawStatus === 'overdue') effectiveStatus = 'overdue';
    else if (daysLeft <= 1) effectiveStatus = 'due_soon';
    else effectiveStatus = 'paying';
  }

  return {
    id: Number(row.id),
    owner_id: Number(row.owner_id),
    owner_username: String(row.owner_username || ''),
    owner_role: String(row.owner_role || 'admin'),
    data_plain: dataPlain,
    account_username: accountUsername,
    original_price: originalPrice,
    paid_amount: paidAmount,
    paid_percent: paidPercent,
    remaining_amount: remainingAmount,
    buyer_name: String(row.buyer_name || ''),
    buyer_contact: String(row.buyer_contact || ''),
    due_date: dueDate,
    next_due_date: nextDueDate,
    reminder_cycle: reminderCycle,
    days_left: daysLeft,
    effective_status: effectiveStatus,
    status: rawStatus,
    note: String(row.note || ''),
    check_status: String(row.check_status || ''),
    check_message: String(row.check_message || ''),
    checked_at: row.checked_at ? String(row.checked_at) : null,
    reminded_before_1d_date: normalizeDateStr(row.reminded_before_1d_date_str || row.reminded_before_1d_date),
    reminded_due_date: normalizeDateStr(row.reminded_due_date_str || row.reminded_due_date),
    last_reminder_error: String(row.last_reminder_error || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function matchesFilters(
  item: InstallmentRowDto,
  opts: { status?: string; checkStatus?: string; q?: string }
): boolean {
  if (opts.status) {
    if (opts.status === 'due_soon' && item.effective_status !== 'due_soon') return false;
    else if (opts.status === 'overdue' && item.effective_status !== 'overdue') return false;
    else if (opts.status === 'paying' && !['paying', 'due_soon'].includes(item.effective_status)) return false;
    else if (['completed', 'cancelled'].includes(opts.status) && item.status !== opts.status) return false;
  }
  if (opts.checkStatus === 'UNCHECKED') {
    if (item.check_status !== '') return false;
  } else if (opts.checkStatus && item.check_status !== opts.checkStatus) {
    return false;
  }
  const qLower = String(opts.q || '').trim().toLowerCase();
  if (qLower) {
    const fields = [
      item.data_plain,
      item.buyer_name,
      item.buyer_contact,
      item.note,
      item.check_message,
      item.owner_username,
      item.due_date,
    ];
    if (!fields.some((f) => f.toLowerCase().includes(qLower))) return false;
  }
  return true;
}

export async function queryPaginatedInstallments(opts: {
  ownerId?: number;
  status?: string;
  checkStatus?: string;
  q?: string;
  page?: number;
  limit?: number;
}) {
  await ensureInstallmentsTable();
  const { todayVn } = getVnDates();
  const where = opts.ownerId && opts.ownerId > 0 ? `WHERE i.owner_id = $1` : '';
  const params = opts.ownerId && opts.ownerId > 0 ? [opts.ownerId] : [];

  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT i.*,
            TO_CHAR(i.due_date, 'YYYY-MM-DD') AS due_date_str,
            TO_CHAR(i.reminded_before_1d_date, 'YYYY-MM-DD') AS reminded_before_1d_date_str,
            TO_CHAR(i.reminded_due_date, 'YYYY-MM-DD') AS reminded_due_date_str,
            u.username AS owner_username, u.role AS owner_role
     FROM installment_accounts i
     JOIN users u ON u.id = i.owner_id
     ${where}
     ORDER BY
       CASE WHEN i.status IN ('completed', 'cancelled') THEN 1 ELSE 0 END ASC,
       i.due_date ASC,
       i.id DESC`,
    params
  );

  const allItems = rows
    .map((r) => hydrateRow(r, todayVn))
    .sort((a, b) => {
      const aDone = a.status === 'completed' || a.status === 'cancelled' ? 1 : 0;
      const bDone = b.status === 'completed' || b.status === 'cancelled' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      const dCmp = (a.next_due_date || a.due_date).localeCompare(b.next_due_date || b.due_date);
      return dCmp !== 0 ? dCmp : b.id - a.id;
    });
  const summary = {
    totalCount: allItems.length,
    payingCount: allItems.filter((x) => x.effective_status === 'paying' || x.effective_status === 'due_soon').length,
    dueSoonCount: allItems.filter((x) => x.effective_status === 'due_soon').length,
    overdueCount: allItems.filter((x) => x.effective_status === 'overdue').length,
    completedCount: allItems.filter((x) => x.status === 'completed').length,
    totalPaidAmount: allItems
      .filter((x) => x.status !== 'cancelled')
      .reduce((acc, x) => acc + x.paid_amount, 0),
    totalRemainingAmount: allItems
      .filter((x) => x.status === 'paying' || x.status === 'overdue')
      .reduce((acc, x) => acc + x.remaining_amount, 0),
  };

  const filtered = allItems.filter((item) => matchesFilters(item, opts));
  const page = Math.max(1, Number(opts.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(opts.limit) || 20));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  return {
    items: filtered.slice(offset, offset + limit),
    total,
    page: safePage,
    limit,
    totalPages,
    summary,
  };
}

export async function queryInstallmentCheckIds(opts: {
  ownerId?: number;
  status?: string;
  checkStatus?: string;
  q?: string;
}): Promise<number[]> {
  await ensureInstallmentsTable();
  const { todayVn } = getVnDates();
  const where = opts.ownerId && opts.ownerId > 0 ? `WHERE i.owner_id = $1` : '';
  const params = opts.ownerId && opts.ownerId > 0 ? [opts.ownerId] : [];

  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT i.*,
            TO_CHAR(i.due_date, 'YYYY-MM-DD') AS due_date_str,
            u.username AS owner_username, u.role AS owner_role
     FROM installment_accounts i
     JOIN users u ON u.id = i.owner_id
     ${where}
     ORDER BY
       (CASE WHEN COALESCE(i.check_status, '') = '' THEN 0 ELSE 1 END) ASC,
       i.due_date ASC,
       i.id DESC`,
    params
  );

  return rows
    .map((r) => hydrateRow(r, todayVn))
    .filter((item) => item.status !== 'cancelled')
    .filter((item) => matchesFilters(item, opts))
    .map((item) => item.id);
}

export async function createInstallmentRecord(opts: {
  ownerId: number;
  credentials: string;
  originalPrice: number;
  paidAmount?: number;
  paidPercent?: number;
  buyerName: string;
  buyerContact?: string;
  dueDate: string;
  reminderCycle?: string;
  note?: string;
  status?: string;
}): Promise<{ id: number; error?: string }> {
  await ensureInstallmentsTable();
  const creds = String(opts.credentials || '').trim();
  if (!creds || !creds.includes('|')) {
    return { id: 0, error: 'Vui lòng nhập tài khoản|mật khẩu đúng định dạng (có dấu |).' };
  }
  const dueDate = normalizeDateStr(opts.dueDate);
  if (!dueDate) {
    return { id: 0, error: 'Vui lòng chọn hạn thanh toán hợp lệ (YYYY-MM-DD).' };
  }
  const buyerName = String(opts.buyerName || '').trim();
  if (!buyerName) {
    return { id: 0, error: 'Vui lòng nhập tên người mua.' };
  }
  const { originalPrice, paidAmount, paidPercent } = computePaidFields(
    opts.originalPrice,
    opts.paidAmount,
    opts.paidPercent
  );
  if (originalPrice <= 0) {
    return { id: 0, error: 'Giá gốc phải lớn hơn 0.' };
  }
  const validStatus = ['paying', 'completed', 'overdue', 'cancelled'].includes(String(opts.status))
    ? String(opts.status)
    : paidAmount >= originalPrice
    ? 'completed'
    : 'paying';
  const reminderCycle = normalizeReminderCycle(opts.reminderCycle);

  const r = await db.queryOne<{ id: number }>(
    `INSERT INTO installment_accounts (
       owner_id, data_enc, original_price, paid_amount, paid_percent,
       buyer_name, buyer_contact, due_date, reminder_cycle, note, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10, $11)
     RETURNING id`,
    [
      opts.ownerId,
      encryptSensitive(creds),
      originalPrice,
      paidAmount,
      paidPercent,
      buyerName,
      String(opts.buyerContact || '').trim(),
      dueDate,
      reminderCycle,
      String(opts.note || '').trim(),
      validStatus,
    ]
  );
  return { id: Number(r!.id) };
}

export async function updateInstallmentRecord(opts: {
  id: number;
  ownerIdLimit?: number;
  credentials: string;
  originalPrice: number;
  paidAmount?: number;
  paidPercent?: number;
  buyerName: string;
  buyerContact?: string;
  dueDate: string;
  reminderCycle?: string;
  note?: string;
  status?: string;
}): Promise<{ ok: boolean; error?: string }> {
  await ensureInstallmentsTable();
  const existing = await db.queryOne<{
    id: number;
    owner_id: number;
    data_enc: string;
    due_date_str: string;
    reminder_cycle: string;
  }>(
    `SELECT id, owner_id, data_enc, TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date_str, reminder_cycle FROM installment_accounts WHERE id = $1`,
    [opts.id]
  );
  if (!existing) return { ok: false, error: 'Không tìm thấy acc góp.' };
  if (opts.ownerIdLimit && existing.owner_id !== opts.ownerIdLimit) {
    return { ok: false, error: 'Bạn không có quyền chỉnh sửa acc góp này.' };
  }

  const creds = String(opts.credentials || '').trim();
  if (!creds || !creds.includes('|')) {
    return { ok: false, error: 'Tài khoản|mật khẩu phải đúng định dạng có dấu |.' };
  }
  const dueDate = normalizeDateStr(opts.dueDate);
  if (!dueDate) {
    return { ok: false, error: 'Hạn góp không hợp lệ.' };
  }
  const buyerName = String(opts.buyerName || '').trim();
  if (!buyerName) {
    return { ok: false, error: 'Tên người mua không được để trống.' };
  }

  const { originalPrice, paidAmount, paidPercent } = computePaidFields(
    opts.originalPrice,
    opts.paidAmount,
    opts.paidPercent
  );
  if (originalPrice <= 0) {
    return { ok: false, error: 'Giá gốc phải lớn hơn 0.' };
  }
  const validStatus = ['paying', 'completed', 'overdue', 'cancelled'].includes(String(opts.status))
    ? String(opts.status)
    : paidAmount >= originalPrice
    ? 'completed'
    : 'paying';
  const reminderCycle = normalizeReminderCycle(opts.reminderCycle);

  const credsChanged = decryptSensitive(existing.data_enc) !== creds;
  const scheduleChanged =
    existing.due_date_str !== dueDate || normalizeReminderCycle(existing.reminder_cycle) !== reminderCycle;

  await db.query(
    `UPDATE installment_accounts
     SET data_enc = $1,
         original_price = $2,
         paid_amount = $3,
         paid_percent = $4,
         buyer_name = $5,
         buyer_contact = $6,
         due_date = $7::date,
         reminder_cycle = $8,
         note = $9,
         status = $10,
         check_status = CASE WHEN $11 THEN '' ELSE check_status END,
         check_message = CASE WHEN $11 THEN '' ELSE check_message END,
         checked_at = CASE WHEN $11 THEN NULL ELSE checked_at END,
         reminded_before_1d_date = CASE WHEN $12 THEN NULL ELSE reminded_before_1d_date END,
         reminded_due_date = CASE WHEN $12 THEN NULL ELSE reminded_due_date END,
         updated_at = NOW()
     WHERE id = $13`,
    [
      encryptSensitive(creds),
      originalPrice,
      paidAmount,
      paidPercent,
      buyerName,
      String(opts.buyerContact || '').trim(),
      dueDate,
      reminderCycle,
      String(opts.note || '').trim(),
      validStatus,
      credsChanged,
      scheduleChanged,
      opts.id,
    ]
  );
  return { ok: true };
}

export type FastCheckTaskEnqueuer = <T>(task: () => Promise<T>, minDelayMs?: number) => Promise<T>;

export async function runInstallmentSingleCheck(
  id: number,
  ownerIdLimit: number | undefined,
  enqueue: FastCheckTaskEnqueuer
) {
  await ensureInstallmentsTable();
  const row = await db.queryOne<{ id: number; owner_id: number; data_enc: string; status: string }>(
    `SELECT id, owner_id, data_enc, status FROM installment_accounts WHERE id = $1`,
    [id]
  );
  if (!row) return { status: 404, body: { error: 'Không tìm thấy acc trả góp.' } };
  if (ownerIdLimit && row.owner_id !== ownerIdLimit) {
    return { status: 403, body: { error: 'Bạn không có quyền check acc góp này.' } };
  }

  const creds = decryptSensitive(row.data_enc);
  const { checkGarenaAccountFast } = await import('./fastChecker.ts');
  const result = await enqueue(() => checkGarenaAccountFast(creds, 12000), 1200);

  await db.query(
    `UPDATE installment_accounts SET check_status = $1, check_message = $2, checked_at = NOW(), updated_at = NOW() WHERE id = $3`,
    [result.status, result.message, row.id]
  );

  return {
    status: 200,
    body: {
      ok: true,
      id: row.id,
      check_status: result.status,
      check_message: result.message,
      checked_at: new Date().toISOString(),
      result,
    },
  };
}

export async function runInstallmentBatchCheck(
  ids: number[],
  waitMs: number,
  ownerIdLimit: number | undefined,
  enqueue: FastCheckTaskEnqueuer
) {
  await ensureInstallmentsTable();
  const cleanIds = ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 20);
  if (!cleanIds.length) {
    return { status: 400, body: { error: 'Danh sách ID acc góp không hợp lệ.' } };
  }

  const { rows } = await db.query<{ id: number; data_enc: string }>(
    ownerIdLimit
      ? `SELECT id, data_enc FROM installment_accounts WHERE owner_id = $1 AND status <> 'cancelled' AND id = ANY($2::int[]) ORDER BY due_date ASC, id DESC`
      : `SELECT id, data_enc FROM installment_accounts WHERE status <> 'cancelled' AND id = ANY($1::int[]) ORDER BY due_date ASC, id DESC`,
    ownerIdLimit ? [ownerIdLimit, cleanIds] : [cleanIds]
  );

  if (!rows.length) {
    return { status: 400, body: { error: 'Không có tài khoản góp hợp lệ để check.' } };
  }

  const { checkGarenaAccountFast } = await import('./fastChecker.ts');
  const results: Array<{
    id: number;
    itemCode: string;
    check_status: string;
    check_message: string;
    elapsedMs: number;
    rateLimited: boolean;
  }> = [];
  let stoppedEarly = false;
  let stopReason = '';

  for (const row of rows) {
    const creds = decryptSensitive(row.data_enc);
    const result = await enqueue(() => checkGarenaAccountFast(creds, 12000), Math.max(waitMs, 1500));
    await db.query(
      `UPDATE installment_accounts SET check_status = $1, check_message = $2, checked_at = NOW(), updated_at = NOW() WHERE id = $3`,
      [result.status, result.message, row.id]
    );
    results.push({
      id: row.id,
      itemCode: creds.split('|')[0] || String(row.id),
      check_status: result.status,
      check_message: result.message,
      elapsedMs: result.elapsedMs,
      rateLimited: result.rateLimited,
    });
    if (result.rateLimited) {
      stoppedEarly = true;
      stopReason = result.message;
      break;
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      checkedCount: results.length,
      totalSelected: rows.length,
      liveCount: results.filter((r) => r.check_status === 'LIVE').length,
      stoppedEarly,
      stopReason,
      results,
    },
  };
}

let reminderSweepRunning = false;

export function resolveInstallmentReminderRecipients(ownerEmail: string, fallbackEmail: string): string[] {
  const cleanOwner = String(ownerEmail || '').trim();
  if (cleanOwner && cleanOwner.includes('@')) {
    return [cleanOwner];
  }
  const cleanFallback = String(fallbackEmail || '').trim();
  if (cleanFallback && cleanFallback.includes('@')) {
    return [cleanFallback];
  }
  return [];
}

export async function checkAndSendInstallmentReminders(opts?: { ownerId?: number }): Promise<{
  dueCandidates: number;
  sentCount: number;
  skippedUnconfigured: boolean;
  errors: string[];
  sentDetails: Array<{ id: number; accountUsername: string; kind: 'before_1d' | 'due_today'; recipients: string[] }>;
}> {
  if (reminderSweepRunning) {
    return { dueCandidates: 0, sentCount: 0, skippedUnconfigured: false, errors: [], sentDetails: [] };
  }
  reminderSweepRunning = true;
  try {
    await ensureInstallmentsTable();
    const { todayVn, tomorrowVn } = getVnDates();

    const [{ rows: candidateRows }, shopSetting, shopNameSetting, primaryAdmin] = await Promise.all([
      db.query<Record<string, unknown>>(
        opts?.ownerId
          ? `SELECT i.*,
                    TO_CHAR(i.due_date, 'YYYY-MM-DD') AS due_date_str,
                    TO_CHAR(i.reminded_before_1d_date, 'YYYY-MM-DD') AS reminded_before_1d_date_str,
                    TO_CHAR(i.reminded_due_date, 'YYYY-MM-DD') AS reminded_due_date_str,
                    u.username AS owner_username, u.email AS owner_email, u.role AS owner_role
             FROM installment_accounts i
             JOIN users u ON u.id = i.owner_id
             WHERE i.owner_id = $1 AND i.status IN ('paying', 'overdue')
               AND (TO_CHAR(i.due_date, 'YYYY-MM-DD') IN ($2, $3) OR i.reminder_cycle IN ('weekly', 'monthly'))`
          : `SELECT i.*,
                    TO_CHAR(i.due_date, 'YYYY-MM-DD') AS due_date_str,
                    TO_CHAR(i.reminded_before_1d_date, 'YYYY-MM-DD') AS reminded_before_1d_date_str,
                    TO_CHAR(i.reminded_due_date, 'YYYY-MM-DD') AS reminded_due_date_str,
                    u.username AS owner_username, u.email AS owner_email, u.role AS owner_role
             FROM installment_accounts i
             JOIN users u ON u.id = i.owner_id
             WHERE i.status IN ('paying', 'overdue')
               AND (TO_CHAR(i.due_date, 'YYYY-MM-DD') IN ($1, $2) OR i.reminder_cycle IN ('weekly', 'monthly'))`,
        opts?.ownerId ? [opts.ownerId, todayVn, tomorrowVn] : [todayVn, tomorrowVn]
      ),
      db.queryOne<{ value: string }>(`SELECT value FROM settings WHERE key = 'installment_notify_email'`),
      db.queryOne<{ value: string }>(`SELECT value FROM settings WHERE key = 'shop_name'`),
      db.queryOne<{ email: string }>(`SELECT email FROM users WHERE role = 'admin' AND status = 'active' ORDER BY id ASC LIMIT 1`),
    ]);

    const shopEmail =
      shopSetting?.value?.trim() ||
      process.env.SHOP_NOTIFY_EMAIL?.trim() ||
      primaryAdmin?.email?.trim() ||
      '';
    const shopName = shopNameSetting?.value?.trim() || 'SHOPMINH5';

    const tasks: Array<{ row: Record<string, unknown>; dto: InstallmentRowDto; kind: 'before_1d' | 'due_today' }> = [];
    for (const r of candidateRows) {
      const dto = hydrateRow(r, todayVn);
      const targetDue = dto.next_due_date || dto.due_date;
      if (!targetDue) continue;
      if (targetDue === tomorrowVn && dto.reminded_before_1d_date !== targetDue) {
        tasks.push({ row: r, dto, kind: 'before_1d' });
      }
      if (targetDue === todayVn && dto.reminded_due_date !== targetDue) {
        tasks.push({ row: r, dto, kind: 'due_today' });
      }
    }

    if (!tasks.length) {
      return { dueCandidates: 0, sentCount: 0, skippedUnconfigured: false, errors: [], sentDetails: [] };
    }

    if (!isEmailConfigured()) {
      return {
        dueCandidates: tasks.length,
        sentCount: 0,
        skippedUnconfigured: true,
        errors: ['Chưa cấu hình RESEND_API_KEY hoặc SMTP để gửi email nhắc hạn.'],
        sentDetails: [],
      };
    }

    const errors: string[] = [];
    const sentDetails: Array<{ id: number; accountUsername: string; kind: 'before_1d' | 'due_today'; recipients: string[] }> = [];

    for (const t of tasks) {
      const ownerEmail = String(t.row.owner_email || '').trim();
      const recipients = resolveInstallmentReminderRecipients(ownerEmail, shopEmail);
      if (!recipients.length) {
        errors.push(`Acc #${t.dto.id} (${t.dto.account_username}): Tài khoản quản lý chưa có email nhận thông báo.`);
        continue;
      }

      const targetDue = t.dto.next_due_date || t.dto.due_date;
      try {
        await sendInstallmentReminderEmail({
          to: recipients,
          accountUsername: t.dto.account_username,
          remainingAmount: t.dto.remaining_amount,
          paidAmount: t.dto.paid_amount,
          paidPercent: t.dto.paid_percent,
          originalPrice: t.dto.original_price,
          buyerName: t.dto.buyer_name,
          buyerContact: t.dto.buyer_contact,
          dueDate: targetDue,
          reminderCycle: t.dto.reminder_cycle,
          kind: t.kind,
          note: t.dto.note,
          ownerUsername: t.dto.owner_username,
          shopName,
        });

        await db.query(
          t.kind === 'before_1d'
            ? `UPDATE installment_accounts SET reminded_before_1d_date = $1::date, last_reminder_error = '', updated_at = NOW() WHERE id = $2`
            : `UPDATE installment_accounts SET reminded_due_date = $1::date, last_reminder_error = '', updated_at = NOW() WHERE id = $2`,
          [targetDue, t.dto.id]
        );
        sentDetails.push({
          id: t.dto.id,
          accountUsername: t.dto.account_username,
          kind: t.kind,
          recipients,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gửi email thất bại';
        errors.push(`Acc ${t.dto.account_username}: ${msg}`);
        await db.query(`UPDATE installment_accounts SET last_reminder_error = $1, updated_at = NOW() WHERE id = $2`, [
          msg.slice(0, 400),
          t.dto.id,
        ]);
      }
    }

    return {
      dueCandidates: tasks.length,
      sentCount: sentDetails.length,
      skippedUnconfigured: false,
      errors,
      sentDetails,
    };
  } finally {
    reminderSweepRunning = false;
  }
}
