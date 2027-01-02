import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import { db } from './db.ts';
import { generateRandomPassword, isEmailConfigured, sendPasswordResetEmail } from './mailer.ts';
import {
  checkAndSendInstallmentReminders,
  createInstallmentRecord,
  ensureInstallmentsTable,
  queryInstallmentCheckIds,
  queryPaginatedInstallments,
  runInstallmentBatchCheck,
  runInstallmentSingleCheck,
  updateInstallmentRecord,
} from './installments.ts';
import {
  checkRateLimit,
  decryptSensitive,
  encryptSensitive,
  generateCsrfToken,
  hashPassword,
  maskUsername,
  resetRateLimit,
  signSession,
  slugify,
  verifyPassword,
  verifySession,
} from './security.ts';

interface AuthUser {
  id: number;
  username: string;
  email: string;
  balance: number;
  commission_balance: number;
  role: 'member' | 'ctv' | 'admin';
  ref_code: string;
  status: 'active' | 'locked';
  created_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser | null;
    }
  }
}

const app = express();
app.set('trust proxy', true);

app.use(['/api/admin/upload', '/api/ctv/upload'], express.json({ limit: '15mb' }));
app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());

function getClientIp(req: Request): string {
  const raw = String(req.headers['cf-connecting-ip'] || req.ip || 'unknown');
  return raw.split(',')[0].trim() || 'unknown';
}

async function verifyTurnstileIfConfigured(
  req: Request,
  token: unknown,
  expectedAction: string
): Promise<{ ok: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET?.trim();
  if (!secret) {
    return { ok: true };
  }
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) {
    return { ok: false, error: 'Vui lòng hoàn tất xác minh bảo mật Turnstile.' };
  }
  const expectedHostnames = new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
  try {
    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        secret,
        response: token,
        remoteip: getClientIp(req),
      }),
    });
    if (!resp.ok) {
      return { ok: false, error: 'Không xác minh được Turnstile. Vui lòng thử lại.' };
    }
    const result = (await resp.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
    };
    const host = String(result.hostname || '').toLowerCase();
    const isProd = process.env.NODE_ENV === 'production';
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    const reqHost = String(req.hostname || '').toLowerCase();
    const hostnameValid =
      expectedHostnames.size > 0
        ? expectedHostnames.has(host)
        : !(isProd && isLocalHost) && (!reqHost || host === reqHost);
    if (!result.success || result.action !== expectedAction || !hostnameValid) {
      return { ok: false, error: 'Xác minh Turnstile không hợp lệ hoặc đã hết hạn.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Lỗi kết nối xác minh Turnstile. Vui lòng thử lại.' };
  }
}

// Attach authenticated user from signed HttpOnly cookie
app.use(async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const token = req.cookies?.shop_session as string | undefined;
    const payload = verifySession(token);
    if (payload) {
      const user = await db.queryOne<AuthUser>(
        `SELECT id, username, email, balance, commission_balance, role, ref_code, status, created_at
         FROM users WHERE id = $1`,
        [payload.uid]
      );
      req.user = user && user.status === 'active' ? user : null;
    } else {
      req.user = null;
    }
    next();
  } catch (err) {
    next(err);
  }
});

// CSRF protection for mutating API requests (webhooks verify their own bearer/apikey secret; /store/visit is anonymous analytics)
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (
    ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ||
    req.path.startsWith('/webhooks/') ||
    req.path === '/store/visit'
  ) {
    return next();
  }
  const cookieToken = req.cookies?.csrf_token as string | undefined;
  const headerToken = req.headers['x-csrf-token'] as string | undefined;
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return res.status(403).json({ error: 'CSRF token không hợp lệ. Vui lòng tải lại trang.' });
  }
  next();
});

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
  }
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Chưa đăng nhập.' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Bạn không có quyền truy cập trang quản trị.' });
  }
  next();
}

function requireCtv(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Chưa đăng nhập.' });
  }
  if (req.user.role !== 'ctv') {
    return res.status(403).json({ error: 'Chỉ tài khoản Cộng tác viên mới có quyền truy cập.' });
  }
  next();
}

async function getAllSettings(): Promise<Record<string, string>> {
  const { rows } = await db.query<{ key: string; value: string }>(`SELECT key, value FROM settings`);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

async function logAdmin(admin: AuthUser, action: string, target: string, detail: string) {
  await db.query(
    `INSERT INTO admin_logs (admin_id, admin_username, action, target, detail) VALUES ($1, $2, $3, $4, $5)`,
    [admin.id, admin.username, action, target, detail]
  );
}

// ---------------- AUTH ROUTES ----------------

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

app.get('/api/auth/csrf', (req: Request, res: Response) => {
  let token = req.cookies?.csrf_token as string | undefined;
  if (!token) {
    token = generateCsrfToken();
    res.cookie('csrf_token', token, {
      httpOnly: false,
      sameSite: 'lax',
      secure: isHttpsRequest(req),
      path: '/',
    });
  }
  res.json({
    csrfToken: token,
    turnstileSiteKey: (process.env.TURNSTILE_SITE_KEY || '').trim(),
  });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  res.json({ user: req.user ?? null });
});

app.get('/api/auth/check-username', async (req: Request, res: Response) => {
  const clientIp = getClientIp(req);
  const rate = checkRateLimit(`checkuser-ip:${clientIp}`, 40, 60 * 1000);
  if (!rate.allowed) {
    return res.status(429).json({
      valid: false,
      available: false,
      error: `Kiểm tra quá nhanh. Thử lại sau ${rate.retryAfterSec} giây.`,
    });
  }
  const cleanUser = String(req.query.username || '').trim();
  if (!/^[a-zA-Z0-9_]{4,24}$/.test(cleanUser)) {
    return res.json({ valid: false, available: false, error: 'Tên tài khoản cần 4-24 ký tự (chữ, số, dấu gạch dưới).' });
  }
  const existing = await db.queryOne(`SELECT id FROM users WHERE LOWER(username) = LOWER($1)`, [cleanUser]);
  return res.json({
    valid: true,
    available: !existing,
    error: existing ? 'Tên tài khoản đã tồn tại.' : null,
  });
});

app.post('/api/auth/register', async (req: Request, res: Response) => {
  const clientIp = getClientIp(req);
  const regRate = checkRateLimit(`register-ip:${clientIp}`, 5, 60 * 60 * 1000);
  if (!regRate.allowed) {
    return res.status(429).json({
      error: `Bạn đăng ký quá nhiều lần từ IP này. Vui lòng thử lại sau ${regRate.retryAfterSec} giây.`,
    });
  }

  const { username, password, email = '', refCode = '', turnstileToken } = req.body ?? {};
  const tsCheck = await verifyTurnstileIfConfigured(req, turnstileToken, 'register');
  if (!tsCheck.ok) {
    return res.status(403).json({ error: tsCheck.error });
  }
  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '');
  const cleanEmail = String(email || '').trim().toLowerCase();

  if (!/^[a-zA-Z0-9_]{4,24}$/.test(cleanUser)) {
    return res.status(400).json({ error: 'Tên tài khoản phải từ 4-24 ký tự (chữ, số, dấu gạch dưới).' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Vui lòng nhập địa chỉ email hợp lệ để dùng khi khôi phục mật khẩu.' });
  }
  if (cleanPass.length < 6) {
    return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
  }

  const existing = await db.queryOne(`SELECT id FROM users WHERE LOWER(username) = LOWER($1)`, [cleanUser]);
  if (existing) {
    return res.status(409).json({ error: 'Tên tài khoản đã tồn tại. Vui lòng chọn tên khác.' });
  }
  const existingEmail = await db.queryOne(`SELECT id FROM users WHERE LOWER(email) = LOWER($1)`, [cleanEmail]);
  if (existingEmail) {
    return res.status(409).json({ error: 'Email này đã được sử dụng cho tài khoản khác.' });
  }

  let referredBy: number | null = null;
  if (refCode) {
    const refUser = await db.queryOne<{ id: number }>(
      `SELECT id FROM users WHERE UPPER(ref_code) = UPPER($1)`,
      [String(refCode).trim()]
    );
    if (refUser) referredBy = refUser.id;
  }

  const newRefCode = `${cleanUser.toUpperCase().slice(0, 6)}${Math.floor(10 + Math.random() * 89)}`;
  let user: AuthUser | null = null;
  try {
    user = await db.queryOne<AuthUser>(
      `INSERT INTO users (username, email, password_hash, balance, commission_balance, role, ref_code, referred_by, status)
       VALUES ($1, $2, $3, 0, 0, 'member', $4, $5, 'active')
       RETURNING id, username, email, balance, commission_balance, role, ref_code, status, created_at`,
      [cleanUser, cleanEmail, hashPassword(cleanPass), newRefCode, referredBy]
    );
  } catch (err: unknown) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      return res.status(409).json({ error: 'Tên tài khoản hoặc email đã tồn tại.' });
    }
    throw err;
  }

  const token = signSession({ uid: user!.id, role: 'member', exp: Date.now() + 7 * 24 * 3600 * 1000 });
  res.cookie('shop_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    maxAge: 7 * 24 * 3600 * 1000,
    path: '/',
  });

  res.status(201).json({ user, redirectTo: '/home' });
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const { username, password, remember = true, turnstileToken } = req.body ?? {};
  const cleanUser = String(username || '').trim();
  const clientIp = getClientIp(req);
  const ipRate = checkRateLimit(`login-ip:${clientIp}`, 20, 5 * 60 * 1000);
  if (!ipRate.allowed) {
    return res
      .status(429)
      .json({ error: `IP gửi quá nhiều yêu cầu đăng nhập. Vui lòng thử lại sau ${ipRate.retryAfterSec} giây.` });
  }
  const rateKey = `login:${clientIp}:${cleanUser.toLowerCase()}`;
  const rate = checkRateLimit(rateKey, 8, 5 * 60 * 1000);
  if (!rate.allowed) {
    return res
      .status(429)
      .json({ error: `Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` });
  }

  const tsCheck = await verifyTurnstileIfConfigured(req, turnstileToken, 'login');
  if (!tsCheck.ok) {
    return res.status(403).json({ error: tsCheck.error });
  }

  const userRow = await db.queryOne<AuthUser & { password_hash: string }>(
    `SELECT * FROM users WHERE LOWER(username) = LOWER($1)`,
    [cleanUser]
  );

  if (!userRow || !verifyPassword(String(password || ''), userRow.password_hash)) {
    return res.status(401).json({ error: 'Tài khoản hoặc mật khẩu không chính xác.' });
  }
  if (userRow.status === 'locked') {
    return res.status(403).json({ error: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ hỗ trợ.' });
  }

  resetRateLimit(rateKey);
  const maxAge = remember ? 14 * 24 * 3600 * 1000 : 24 * 3600 * 1000;
  const token = signSession({ uid: userRow.id, role: userRow.role, exp: Date.now() + maxAge });
  res.cookie('shop_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    maxAge,
    path: '/',
  });

  const { password_hash: _ph, ...safeUser } = userRow;
  res.json({
    user: safeUser,
    redirectTo: safeUser.role === 'admin' ? '/admin' : safeUser.role === 'ctv' ? '/ctv' : '/home',
  });
});

app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Vui lòng nhập địa chỉ email hợp lệ.' });
  }

  const clientIp = getClientIp(req);
  const ipRate = checkRateLimit(`forgot-ip:${clientIp}`, 10, 15 * 60 * 1000);
  if (!ipRate.allowed) {
    return res.status(429).json({
      error: `IP gửi quá nhiều yêu cầu khôi phục mật khẩu. Vui lòng thử lại sau ${ipRate.retryAfterSec} giây.`,
    });
  }
  const rate = checkRateLimit(`forgot:${clientIp}:${cleanEmail}`, 5, 10 * 60 * 1000);
  if (!rate.allowed) {
    return res.status(429).json({
      error: `Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
    });
  }

  const tsCheck = await verifyTurnstileIfConfigured(req, req.body?.turnstileToken, 'forgot');
  if (!tsCheck.ok) {
    return res.status(403).json({ error: tsCheck.error });
  }

  const userRow = await db.queryOne<{ id: number; username: string; email: string; status: string }>(
    `SELECT id, username, email, status FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
    [cleanEmail]
  );
  if (!userRow) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản nào đăng ký với email này.' });
  }
  if (userRow.status === 'locked') {
    return res.status(403).json({ error: 'Tài khoản của bạn đang bị khóa. Vui lòng liên hệ hỗ trợ.' });
  }

  if (!isEmailConfigured()) {
    return res.status(503).json({
      error: 'Hệ thống chưa cấu hình máy chủ gửi email (SMTP_USER/SMTP_PASS hoặc RESEND_API_KEY). Vui lòng liên hệ Admin qua Zalo để hỗ trợ.',
    });
  }

  const newPassword = generateRandomPassword(10);
  const settings = await getAllSettings();
  try {
    await sendPasswordResetEmail({
      to: userRow.email,
      username: userRow.username,
      newPassword,
      shopName: settings.shop_name || 'SHOPMINH5',
    });
  } catch (err) {
    console.error('Forgot password mail error:', err);
    return res.status(502).json({
      error: 'Không thể gửi email lúc này. Vui lòng kiểm tra cấu hình SMTP/Email hoặc thử lại sau.',
    });
  }

  await db.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [
    hashPassword(newPassword),
    userRow.id,
  ]);

  res.json({
    ok: true,
    message: 'Hệ thống đã đổi sang mật khẩu mới ngẫu nhiên và gửi về email của bạn. Vui lòng kiểm tra hộp thư (kể cả mục Spam).',
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  res.clearCookie('shop_session', { path: '/', sameSite: 'lax', secure: isHttpsRequest(req) });
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAuth, async (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (!newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
  }
  const userRow = await db.queryOne<{ password_hash: string }>(
    `SELECT password_hash FROM users WHERE id = $1`,
    [req.user!.id]
  );
  if (!userRow || !verifyPassword(String(currentPassword || ''), userRow.password_hash)) {
    return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
  }
  await db.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [
    hashPassword(String(newPassword)),
    req.user!.id,
  ]);
  res.json({ ok: true, message: 'Đổi mật khẩu thành công!' });
});

// ---------------- PUBLIC STOREFRONT ROUTES ----------------

const LOG_PRICE_TIERS = [
  {
    slug: 'acc-lien-quan-log-duoi-1tr',
    name: 'ACC LIÊN QUÂN LOG DƯỚI 1TR',
    badge_text: 'DƯỚI 1 TRIỆU',
    price_label: 'Dưới 1.000.000 ₫',
    imageKey: 'log_tier_image_duoi_1tr',
    defaultImage: '/art/log-duoi-1tr.jpg',
    min: 0,
    max: 999999,
    displayPrice: 500000,
    description: 'Tự động lọc tất cả tài khoản Acc Liên Quân LOG có giá dưới 1.000.000 ₫.',
  },
  {
    slug: 'acc-lien-quan-log-1tr-den-3tr',
    name: 'ACC LIÊN QUÂN LOG 1TR ĐẾN 3TR',
    badge_text: '1TR ĐẾN 3TR',
    price_label: '1.000.000 ₫ - 3.000.000 ₫',
    imageKey: 'log_tier_image_1tr_3tr',
    defaultImage: '/art/log-1tr-3tr.jpg',
    min: 1000000,
    max: 3000000,
    displayPrice: 2000000,
    description: 'Tự động lọc tất cả tài khoản Acc Liên Quân LOG có giá từ 1.000.000 ₫ đến 3.000.000 ₫.',
  },
  {
    slug: 'acc-lien-quan-log-3tr-den-5tr',
    name: 'ACC LIÊN QUÂN LOG 3TR ĐẾN 5TR',
    badge_text: '3TR ĐẾN 5TR',
    price_label: '3.000.000 ₫ - 5.000.000 ₫',
    imageKey: 'log_tier_image_3tr_5tr',
    defaultImage: '/art/log-3tr-5tr.jpg',
    min: 3000001,
    max: 5000000,
    displayPrice: 4000000,
    description: 'Tự động lọc tất cả tài khoản Acc Liên Quân LOG có giá từ 3.000.000 ₫ đến 5.000.000 ₫.',
  },
  {
    slug: 'acc-lien-quan-log-tren-5tr',
    name: 'ACC LIÊN QUÂN LOG TRÊN 5TR',
    badge_text: 'TRÊN 5 TRIỆU',
    price_label: 'Trên 5.000.000 ₫',
    imageKey: 'log_tier_image_tren_5tr',
    defaultImage: '/art/log-tren-5tr.jpg',
    min: 5000001,
    max: 999999999,
    displayPrice: 6500000,
    description: 'Tự động lọc tất cả tài khoản Acc Liên Quân LOG VIP có giá trên 5.000.000 ₫.',
  },
];

const PINNED_TOP_DEPOSITS = [
  { username: 'hoangminh99', total: 2450000 },
  { username: 'quangkhai02', total: 1380000 },
];

const SYNTHETIC_RECENT_PURCHASES = [
  { minutesAgo: 32, orderCode: '#8942105', username: 'minhkhang08', productName: 'Acc reg skin bậc SSS', price: 149000 },
  { minutesAgo: 47, orderCode: '#8941982', username: 'tuananhpro', productName: 'ACC LIÊN QUÂN LOG 1TR ĐẾN 3TR', price: 1850000 },
  { minutesAgo: 68, orderCode: '#8941731', username: 'baolong2k4', productName: 'TÚI MÙ TRẮNG CƠ BẢN', price: 69000 },
  { minutesAgo: 95, orderCode: '#8941504', username: 'ducmanh99', productName: 'Acc reg skin bậc SS', price: 49000 },
  { minutesAgo: 128, orderCode: '#8941219', username: 'huyhoang77', productName: 'TÚI MÙ SKIN SSS HOÀNG KIM', price: 150000 },
  { minutesAgo: 165, orderCode: '#8940988', username: 'quocdat_lq', productName: 'ACC LIÊN QUÂN LOG DƯỚI 1TR', price: 650000 },
  { minutesAgo: 210, orderCode: '#8940612', username: 'vanhung2005', productName: 'Acc reg skin bậc SSS', price: 120000 },
  { minutesAgo: 255, orderCode: '#8940301', username: 'khanhduy12', productName: 'ACC LIÊN QUÂN LOG 3TR ĐẾN 5TR', price: 3600000 },
  { minutesAgo: 310, orderCode: '#8939945', username: 'ngocson_vip', productName: 'TÚI MÙ TRẮNG CƠ BẢN', price: 59000 },
  { minutesAgo: 365, orderCode: '#8939512', username: 'thanhdat88', productName: 'ACC LIÊN QUÂN LOG 1TR ĐẾN 3TR', price: 2400000 },
  { minutesAgo: 425, orderCode: '#8939108', username: 'hoangnam03', productName: 'Acc reg skin bậc SS', price: 59000 },
  { minutesAgo: 485, orderCode: '#8938774', username: 'trongphuc9x', productName: 'TÚI MÙ SKIN SSS HOÀNG KIM', price: 199000 },
  { minutesAgo: 540, orderCode: '#8938420', username: 'anhkhoa2026', productName: 'ACC LIÊN QUÂN LOG DƯỚI 1TR', price: 790000 },
  { minutesAgo: 585, orderCode: '#8938119', username: 'phihung_gaming', productName: 'ACC LIÊN QUÂN LOG TRÊN 5TR', price: 5800000 },
];

let siteVisitsTableReady = false;
async function ensureSiteVisitsTable(): Promise<void> {
  if (siteVisitsTableReady) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS site_visits (
      id SERIAL PRIMARY KEY,
      month_key TEXT NOT NULL,
      visit_date DATE NOT NULL DEFAULT CURRENT_DATE,
      visitor_hash TEXT NOT NULL,
      page_views INTEGER NOT NULL DEFAULT 1,
      last_path TEXT NOT NULL DEFAULT '/home',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (visit_date, visitor_hash)
    )
  `);
  siteVisitsTableReady = true;
}

app.post('/api/store/visit', async (req: Request, res: Response) => {
  try {
    await ensureSiteVisitsTable();
    const visitPath = String(req.body?.path || '/home').slice(0, 120);
    // Compute date & month in Vietnam timezone (UTC+7)
    const vnNow = new Date(Date.now() + 7 * 3600 * 1000);
    const visitDate = vnNow.toISOString().slice(0, 10);
    const monthKey = visitDate.slice(0, 7);
    const rawId = `${getClientIp(req)}|${String(req.headers['user-agent'] || '').slice(0, 160)}`;
    const visitorHash = crypto.createHash('sha256').update(rawId).digest('hex').slice(0, 24);

    await db.query(
      `INSERT INTO site_visits (month_key, visit_date, visitor_hash, page_views, last_path)
       VALUES ($1, $2::date, $3, 1, $4)
       ON CONFLICT (visit_date, visitor_hash)
       DO UPDATE SET page_views = site_visits.page_views + 1, last_path = EXCLUDED.last_path, updated_at = NOW()`,
      [monthKey, visitDate, visitorHash, visitPath]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Visit track error:', err);
    res.status(200).json({ ok: false });
  }
});

app.get('/api/store/home', async (_req: Request, res: Response) => {
  const [
    settings,
    { rows: topDepositsRaw },
    { rows: recentRaw },
    { rows: groupsRaw },
    { rows: productsRaw },
  ] = await Promise.all([
    getAllSettings(),
    db.query<{ username: string; total: string | number }>(
      `SELECT u.username, SUM(d.amount) AS total
       FROM deposits d
       JOIN users u ON u.id = d.user_id
       WHERE d.status = 'approved'
         AND DATE_TRUNC('month', d.created_at) = DATE_TRUNC('month', NOW())
       GROUP BY d.user_id, u.username`
    ),
    db.query<{
      order_code: string;
      price: number;
      created_at: string;
      username: string;
      product_name: string;
    }>(
      `SELECT o.order_code, o.price, o.created_at, u.username, p.name AS product_name
       FROM orders o
       JOIN users u ON u.id = o.user_id
       JOIN products p ON p.id = o.product_id
       ORDER BY o.id DESC
       LIMIT 12`
    ),
    db.query<{
      id: number;
      name: string;
      has_search: number;
      sort: number;
    }>(`SELECT * FROM groups ORDER BY sort ASC, id ASC`),
    db.query<{
      id: number;
      group_id: number;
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
      sold_count: number;
      available_stock: string | number;
    }>(
      `SELECT p.*,
        (SELECT COUNT(*) FROM stock_items s WHERE s.product_id = p.id AND s.status = 'available') AS available_stock
       FROM products p
       WHERE p.active = 1
       ORDER BY p.sort ASC, p.id ASC`
    ),
  ]);

  const mergedTopMap = new Map<string, { username: string; total: number }>();
  for (const pin of PINNED_TOP_DEPOSITS) {
    mergedTopMap.set(pin.username.toLowerCase(), { username: pin.username, total: pin.total });
  }
  for (const row of topDepositsRaw) {
    const key = row.username.toLowerCase();
    const prev = mergedTopMap.get(key);
    mergedTopMap.set(key, {
      username: row.username,
      total: (prev ? prev.total : 0) + Number(row.total),
    });
  }

  const topDeposits = Array.from(mergedTopMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 5)
    .map((row, idx) => ({
      rank: idx + 1,
      username: maskUsername(row.username),
      total: row.total,
    }));

  const realPurchases = recentRaw.map((r) => ({
    orderCode: r.order_code,
    price: r.price,
    createdAt: new Date(r.created_at).toISOString(),
    username: maskUsername(r.username),
    productName: r.product_name,
  }));

  const nowMs = Date.now();
  const syntheticPurchases = SYNTHETIC_RECENT_PURCHASES.map((s) => ({
    orderCode: s.orderCode,
    price: s.price,
    createdAt: new Date(nowMs - s.minutesAgo * 60 * 1000).toISOString(),
    username: maskUsername(s.username),
    productName: s.productName,
  }));

  const recentPurchases = [...realPurchases, ...syntheticPurchases]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 16);

  const masterLogProduct = productsRaw.find(
    (p) => p.slug === 'acc-lien-quan-log' || p.name.trim().toLowerCase() === 'acc liên quân log'
  );
  let logStockRows: Array<{ price: number; status: string }> = [];
  if (masterLogProduct) {
    const resStock = await db.query<{ price: number; status: string }>(
      `SELECT price, status FROM stock_items WHERE product_id = $1`,
      [masterLogProduct.id]
    );
    logStockRows = resStock.rows;
  }

  const getDisplaySoldCount = (slug: string, realSold: number): number => {
    const digest = crypto.createHash('sha256').update(`shopminh5:sold:${slug}`).digest();
    const seededBase = 100 + (digest.readUInt32BE(0) % 351); // 100..450
    return Math.min(500, seededBase + Math.max(0, Number(realSold) || 0));
  };

  const groups = groupsRaw.map((g) => {
    const expandedProducts: Array<Record<string, unknown>> = [];
    for (const p of productsRaw.filter((item) => item.group_id === g.id)) {
      if (masterLogProduct && p.id === masterLogProduct.id) {
        for (const tier of LOG_PRICE_TIERS) {
          const inTier = logStockRows.filter((s) => s.price >= tier.min && s.price <= tier.max);
          const realSold = inTier.filter((s) => s.status === 'sold').length;
          expandedProducts.push({
            ...p,
            name: tier.name,
            slug: tier.slug,
            image: settings[tier.imageKey] || tier.defaultImage,
            price: tier.displayPrice,
            price_label: tier.price_label,
            badge_text: tier.badge_text,
            description: tier.description,
            available_stock: inTier.filter((s) => s.status === 'available').length,
            sold_count: getDisplaySoldCount(tier.slug, realSold),
          });
        }
      } else {
        expandedProducts.push({
          ...p,
          available_stock: Number(p.available_stock),
          sold_count: getDisplaySoldCount(p.slug, Number(p.sold_count || 0)),
        });
      }
    }

    return {
      ...g,
      has_search: Boolean(g.has_search),
      products: expandedProducts,
    };
  }).filter((g) => g.products.length > 0);

  const { bank_webhook_token: _secretWebhookToken, ...publicSettings } = settings;
  res.json({
    settings: publicSettings,
    topDeposits,
    recentPurchases,
    groups,
    turnstileSiteKey: (process.env.TURNSTILE_SITE_KEY || '').trim(),
  });
});

async function queryStoreProductItems(
  baseClauses: string[],
  baseParams: Array<string | number>,
  query: Record<string, unknown>
) {
  const clauses = [...baseClauses];
  const params = [...baseParams];

  const priceFilter = String(query.priceFilter || '');
  if (priceFilter === 'under_500k') clauses.push(`price < 500000`);
  else if (priceFilter === '500k_2m') clauses.push(`price BETWEEN 500000 AND 2000000`);
  else if (priceFilter === '2m_5m') clauses.push(`price BETWEEN 2000001 AND 5000000`);
  else if (priceFilter === 'over_5m') clauses.push(`price > 5000000`);

  const q = String(query.q || '').trim();
  if (q) {
    params.push(`%${q}%`);
    const p = `$${params.length}`;
    clauses.push(`(item_code ILIKE ${p} OR label ILIKE ${p} OR note ILIKE ${p} OR rank_info ILIKE ${p})`);
  }

  const sort = String(query.sort || 'default');
  const orderBy =
    sort === 'price_asc'
      ? 'price ASC, id DESC'
      : sort === 'price_desc'
      ? 'price DESC, id DESC'
      : 'id DESC';

  const where = `WHERE ${clauses.join(' AND ')}`;
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(12, Math.max(1, Number(query.limit) || 12));
  const offset = (page - 1) * limit;

  const countRow = await db.queryOne<{ c: string | number }>(
    `SELECT COUNT(*) AS c FROM stock_items ${where}`,
    params
  );
  const total = Number(countRow?.c || 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const { rows: items } = await db.query<Record<string, unknown>>(
    `SELECT id, item_code, account_type, label, rank_info, skins_count, champions_count, price, preview_image, note, created_at
     FROM stock_items
     ${where}
     ORDER BY ${orderBy}
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );

  return { items, total, page, limit, totalPages };
}

app.get('/api/store/products/:slug', async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '');
  const matchedTier = LOG_PRICE_TIERS.find((t) => t.slug === slug);

  if (matchedTier) {
    const master = await db.queryOne<Record<string, unknown>>(
      `SELECT p.*, g.name AS group_name
       FROM products p
       JOIN groups g ON g.id = p.group_id
       WHERE (p.slug = 'acc-lien-quan-log' OR LOWER(p.name) = 'acc liên quân log') AND p.active = 1
       LIMIT 1`
    );
    if (!master) {
      return res.status(404).json({ error: 'Không tìm thấy mục Acc Liên Quân LOG.' });
    }
    const tierCountRow = await db.queryOne<{ c: string | number }>(
      `SELECT COUNT(*) AS c FROM stock_items WHERE product_id = $1 AND status = 'available' AND price BETWEEN $2 AND $3`,
      [master.id, matchedTier.min, matchedTier.max]
    );
    const paged = await queryStoreProductItems(
      [`product_id = $1`, `status = 'available'`, `price BETWEEN $2 AND $3`],
      [Number(master.id), matchedTier.min, matchedTier.max],
      req.query as Record<string, unknown>
    );

    return res.json({
      product: {
        ...master,
        name: matchedTier.name,
        slug: matchedTier.slug,
        price: matchedTier.displayPrice,
        badge_text: matchedTier.badge_text,
        description: matchedTier.description,
        available_stock: Number(tierCountRow?.c || 0),
      },
      ...paged,
    });
  }

  const product = await db.queryOne<Record<string, unknown>>(
    `SELECT p.*, g.name AS group_name,
      (SELECT COUNT(*) FROM stock_items s WHERE s.product_id = p.id AND s.status = 'available') AS available_stock
     FROM products p
     JOIN groups g ON g.id = p.group_id
     WHERE p.slug = $1 AND p.active = 1`,
    [slug]
  );

  if (!product) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
  }

  const paged = await queryStoreProductItems(
    [`product_id = $1`, `status = 'available'`],
    [Number(product.id)],
    req.query as Record<string, unknown>
  );

  res.json({
    product: { ...product, available_stock: Number(product.available_stock || 0) },
    ...paged,
  });
});

// Public Account Detail + +/- 50% Price Recommendations
app.get('/api/store/accounts/:id', async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const account = await db.queryOne<Record<string, unknown>>(
    `SELECT s.id, s.product_id, s.item_code, s.account_type, s.label, s.rank_info, s.skins_count,
            s.champions_count, s.price, s.preview_image, s.note, s.status, s.created_at,
            p.name AS product_name, p.slug AS product_slug, p.can_change_password, g.name AS group_name
     FROM stock_items s
     JOIN products p ON p.id = s.product_id
     JOIN groups g ON g.id = p.group_id
     WHERE s.id = $1`,
    [id]
  );

  if (!account) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  }

  const basePrice = Number(account.price || 0);
  const minPrice = Math.floor(basePrice * 0.5);
  const maxPrice = Math.ceil(basePrice * 1.5);

  const { rows: recommendations } = await db.query<Record<string, unknown>>(
    `SELECT s.id, s.product_id, s.item_code, s.account_type, s.label, s.rank_info, s.skins_count,
            s.champions_count, s.price, s.preview_image, s.note, p.slug AS product_slug, p.name AS product_name
     FROM stock_items s
     JOIN products p ON p.id = s.product_id
     WHERE s.status = 'available'
       AND s.id <> $1
       AND s.price BETWEEN $2 AND $3
     ORDER BY ABS(s.price - $4) ASC, s.id DESC
     LIMIT 4`,
    [id, minPrice, maxPrice, basePrice]
  );

  res.json({ account, recommendations, priceRange: { minPrice, maxPrice } });
});

app.get('/api/store/news', async (_req: Request, res: Response) => {
  const { rows } = await db.query(`SELECT * FROM news ORDER BY id DESC`);
  res.json({ articles: rows });
});

app.get('/api/store/news/:idOrSlug', async (req: Request, res: Response) => {
  const key = String(req.params.idOrSlug || '');
  const numericId = /^\d+$/.test(key) ? Number(key) : -1;
  const article = await db.queryOne<{ id: number }>(
    `SELECT * FROM news WHERE id = $1 OR slug = $2`,
    [numericId, key]
  );
  if (!article) return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
  await db.query(`UPDATE news SET views = views + 1 WHERE id = $1`, [article.id]);
  const updated = await db.queryOne(`SELECT * FROM news WHERE id = $1`, [article.id]);
  res.json({ article: updated });
});

// ---------------- MEMBER ROUTES ----------------

app.post('/api/user/purchase', requireAuth, async (req: Request, res: Response) => {
  const purchaseRate = checkRateLimit(`purchase-user:${req.user!.id}`, 15, 60 * 1000);
  if (!purchaseRate.allowed) {
    return res.status(429).json({
      error: `Bạn thao tác mua hàng quá nhanh. Vui lòng đợi ${purchaseRate.retryAfterSec} giây.`,
    });
  }
  const { productId, stockItemId = null, targetInfo = '', quantity = 1 } = req.body ?? {};
  const qty = Math.max(1, Math.min(20, Number(quantity) || 1));
  const settings = await getAllSettings();

  try {
    const result = await db.withTransaction(async (tx) => {
      const userRow = await tx.queryOne<{
        id: number;
        username: string;
        balance: number;
        referred_by: number | null;
      }>(`SELECT id, username, balance, referred_by FROM users WHERE id = $1 FOR UPDATE`, [req.user!.id]);

      if (!userRow) {
        return { status: 404, body: { error: 'Không tìm thấy người dùng.' } };
      }

      // Direct account checkout (when stockItemId is provided) OR product-level purchase
      interface StockRow {
        id: number;
        product_id: number;
        item_code: string;
        account_type: string;
        label: string;
        price: number;
        seller_id: number | null;
        seller_price: number;
        data_enc: string;
      }

      let targetProductId = Number(productId) || 0;
      let stockItem: StockRow | null = null;

      if (stockItemId) {
        stockItem = await tx.queryOne<StockRow>(
          `SELECT id, product_id, item_code, account_type, label, price, seller_id, seller_price, data_enc
           FROM stock_items
           WHERE id = $1 AND status = 'available' FOR UPDATE`,
          [Number(stockItemId)]
        );
        if (!stockItem) {
          return { status: 409, body: { error: 'Tài khoản này vừa hết hàng hoặc đã có người mua!' } };
        }
        targetProductId = stockItem.product_id;
      }

      const product = await tx.queryOne<{
        id: number;
        name: string;
        price: number;
        type: 'blind_bag' | 'account_select' | 'item' | 'service';
      }>(`SELECT id, name, price, type FROM products WHERE id = $1 AND active = 1`, [targetProductId]);

      if (!product) {
        return { status: 404, body: { error: 'Sản phẩm không tồn tại hoặc đã ngừng bán.' } };
      }

      if (product.type === 'service' || product.type === 'item') {
        if (!String(targetInfo).trim()) {
          return { status: 400, body: { error: 'Vui lòng nhập thông tin tài khoản / UID nhận đơn.' } };
        }
        const totalPrice = product.price * (product.type === 'item' ? qty : 1);
        if (userRow.balance < totalPrice) {
          return {
            status: 400,
            body: {
              error: 'Số dư tài khoản không đủ để thanh toán.',
              insufficientBalance: true,
              required: totalPrice,
              balance: userRow.balance,
              shortfall: totalPrice - userRow.balance,
              zaloLink: settings.zalo_link || 'https://zalo.me/0855809219',
            },
          };
        }

        const newBalance = userRow.balance - totalPrice;
        await tx.query(`UPDATE users SET balance = $1 WHERE id = $2`, [newBalance, userRow.id]);

        const code = `#${product.type === 'service' ? 'SV' : 'IT'}${Math.floor(10000 + Math.random() * 89999)}`;
        if (product.type === 'service') {
          await tx.query(
            `INSERT INTO service_orders (order_code, user_id, product_id, target_info, price, status)
             VALUES ($1, $2, $3, $4, $5, 'pending')`,
            [code, userRow.id, product.id, String(targetInfo).trim(), totalPrice]
          );
        } else {
          await tx.query(
            `INSERT INTO item_orders (order_code, user_id, product_id, quantity, target_info, price, status)
             VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
            [code, userRow.id, product.id, qty, String(targetInfo).trim(), totalPrice]
          );
          await tx.query(
            `INSERT INTO item_logs (user_id, item_name, change_qty, note) VALUES ($1, $2, $3, $4)`,
            [userRow.id, product.name, qty, `Đặt đơn vật phẩm ${code}`]
          );
        }

        await tx.query(`UPDATE products SET sold_count = sold_count + 1 WHERE id = $1`, [product.id]);
        await tx.query(
          `INSERT INTO transactions (user_id, amount, note, balance_after) VALUES ($1, $2, $3, $4)`,
          [userRow.id, -totalPrice, `Đặt ${product.name} (${code})`, newBalance]
        );

        return {
          status: 200,
          body: {
            ok: true,
            orderCode: code,
            type: product.type,
            newBalance,
            message: 'Tạo đơn hàng thành công! Quản trị viên sẽ xử lý trong thời gian sớm nhất.',
          },
        };
      }

      if (!stockItem) {
        stockItem = await tx.queryOne<StockRow>(
          `SELECT id, product_id, item_code, account_type, label, price, seller_id, seller_price, data_enc
           FROM stock_items
           WHERE product_id = $1 AND status = 'available'
           ORDER BY RANDOM() LIMIT 1 FOR UPDATE`,
          [product.id]
        );
      }

      if (!stockItem) {
        return { status: 409, body: { error: 'Sản phẩm hoặc mã tài khoản này vừa hết hàng!' } };
      }

      const finalPrice = stockItem.price || product.price;
      if (userRow.balance < finalPrice) {
        return {
          status: 400,
          body: {
            error: 'Số dư tài khoản không đủ để thanh toán tài khoản này.',
            insufficientBalance: true,
            required: finalPrice,
            balance: userRow.balance,
            shortfall: finalPrice - userRow.balance,
            zaloLink: settings.zalo_link || 'https://zalo.me/0900123456',
          },
        };
      }

      const newBalance = userRow.balance - finalPrice;
      await tx.query(`UPDATE users SET balance = $1 WHERE id = $2`, [newBalance, userRow.id]);

      const orderCode = `#${stockItem.item_code || Math.floor(1000000 + Math.random() * 8999999)}`;
      const sellerId = stockItem.seller_id || null;
      const sellerPayout = sellerId
        ? stockItem.seller_price > 0
          ? stockItem.seller_price
          : Math.round(finalPrice / 1.1)
        : 0;
      const orderRes = await tx.queryOne<{ id: number }>(
        `INSERT INTO orders (order_code, user_id, product_id, price, stock_item_id, seller_id, seller_payout, status, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'completed', 'Giao tự động') RETURNING id`,
        [orderCode, userRow.id, product.id, finalPrice, stockItem.id, sellerId, sellerPayout]
      );

      const markSold = await tx.query(
        `UPDATE stock_items SET status = 'sold', order_id = $1 WHERE id = $2 AND status = 'available'`,
        [orderRes!.id, stockItem.id]
      );
      if (markSold.rowCount !== 1) {
        throw new Error('CONCURRENT_PURCHASE');
      }

      await tx.query(`UPDATE products SET sold_count = sold_count + 1 WHERE id = $1`, [product.id]);
      await tx.query(
        `INSERT INTO transactions (user_id, amount, note, balance_after) VALUES ($1, $2, $3, $4)`,
        [userRow.id, -finalPrice, `Mua ${product.name} (${orderCode})`, newBalance]
      );

      if (userRow.referred_by) {
        const rate = Math.max(0, Number(settings.affiliate_rate_percent || 5));
        const commission = Math.floor((finalPrice * rate) / 100);
        if (commission > 0) {
          await tx.query(`UPDATE users SET commission_balance = commission_balance + $1 WHERE id = $2`, [
            commission,
            userRow.referred_by,
          ]);
        }
      }

      const accountData = decryptSensitive(stockItem.data_enc);
      return {
        status: 200,
        body: {
          ok: true,
          orderCode,
          itemCode: stockItem.item_code,
          accountType: stockItem.account_type,
          label: stockItem.label,
          price: finalPrice,
          newBalance,
          accountData,
          message: 'Thanh toán thành công! Tài khoản đã được giao tự động.',
        },
      };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Lỗi xử lý giao dịch. Vui lòng thử lại.' });
  }
});

app.get('/api/user/orders', requireAuth, async (req: Request, res: Response) => {
  const category = req.query.category as string | undefined;
  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT o.id, o.order_code, o.price, o.status, o.note, o.created_at,
            p.name AS product_name, p.slug AS product_slug, p.category_tag, p.type,
            s.item_code, s.account_type, s.label AS stock_label, s.data_enc
     FROM orders o
     JOIN products p ON p.id = o.product_id
     LEFT JOIN stock_items s ON s.id = o.stock_item_id
     WHERE o.user_id = $1
       ${category ? 'AND p.category_tag = $2' : ''}
     ORDER BY o.id DESC`,
    category ? [req.user!.id, category] : [req.user!.id]
  );

  const orders = rows.map((r) => ({
    ...r,
    account_data: r.data_enc ? decryptSensitive(String(r.data_enc)) : '',
    data_enc: undefined,
  }));
  res.json({ orders });
});

app.get('/api/user/transactions', requireAuth, async (req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT * FROM transactions WHERE user_id = $1 ORDER BY id DESC LIMIT 100`,
    [req.user!.id]
  );
  res.json({ transactions: rows });
});

async function expireStaleBankDeposits() {
  await db.query(
    `UPDATE deposits
     SET status = 'expired', updated_at = NOW()
     WHERE method = 'bank' AND status = 'pending' AND expires_at IS NOT NULL AND expires_at <= NOW()`
  );
}

function buildVietQrUrl(
  bankBin: string,
  accountNo: string,
  amount: number,
  transferCode: string,
  accountName: string
): string {
  const params = new URLSearchParams({
    amount: String(amount),
    addInfo: transferCode,
    accountName,
  });
  return `https://img.vietqr.io/image/${encodeURIComponent(bankBin)}-${encodeURIComponent(accountNo)}-compact2.png?${params.toString()}`;
}

app.get('/api/user/deposits', requireAuth, async (req: Request, res: Response) => {
  await expireStaleBankDeposits();
  const { rows } = await db.query(
    `SELECT id, method, amount, usd_amount, transfer_code, expires_at, detail_masked, status, admin_note, created_at
     FROM deposits WHERE user_id = $1 ORDER BY id DESC`,
    [req.user!.id]
  );
  res.json({ deposits: rows });
});

app.get('/api/user/deposits/active-qr', requireAuth, async (req: Request, res: Response) => {
  await expireStaleBankDeposits();
  const active = await db.queryOne<{
    id: number;
    amount: number;
    transfer_code: string;
    expires_at: string;
  }>(
    `SELECT id, amount, transfer_code, expires_at
     FROM deposits
     WHERE user_id = $1 AND method = 'bank' AND status = 'pending' AND expires_at > NOW()
     ORDER BY id DESC LIMIT 1`,
    [req.user!.id]
  );
  if (!active) {
    return res.json({ activeQr: null });
  }
  const settings = await getAllSettings();
  const bankName = settings.bank_name || 'Ngân hàng TMCP Quân đội (MB Bank)';
  const bankBin = settings.bank_bin || '970422';
  const accountNo = settings.bank_account_no || '780192';
  const accountName = settings.bank_account_name || 'DOAN TUAN MINH';

  res.json({
    activeQr: {
      depositId: active.id,
      bankName,
      bankBin,
      accountNo,
      accountName,
      amount: active.amount,
      transferCode: active.transfer_code,
      expiresAt: active.expires_at,
      qrUrl: buildVietQrUrl(bankBin, accountNo, active.amount, active.transfer_code, accountName),
    },
  });
});

app.post('/api/user/deposits/bank-qr', requireAuth, async (req: Request, res: Response) => {
  const qrRate = checkRateLimit(`qr-user:${req.user!.id}`, 6, 10 * 60 * 1000);
  if (!qrRate.allowed) {
    return res.status(429).json({
      error: `Bạn tạo mã QR quá liên tục. Vui lòng thử lại sau ${qrRate.retryAfterSec} giây.`,
    });
  }
  const numAmount = Math.round(Number(req.body?.amount || 0));
  const settings = await getAllSettings();
  const minVnd = Number(settings.min_deposit_vnd || 10000);

  if (!Number.isFinite(numAmount) || numAmount < minVnd) {
    return res.status(400).json({ error: `Số tiền nạp tối thiểu là ${minVnd.toLocaleString('vi-VN')} ₫.` });
  }

  const bankName = settings.bank_name || 'Ngân hàng TMCP Quân đội (MB Bank)';
  const bankBin = settings.bank_bin || '970422';
  const accountNo = (settings.bank_account_no || '').trim();
  const accountName = (settings.bank_account_name || '').trim();
  if (!accountNo || !accountName) {
    return res.status(400).json({ error: 'Chủ shop chưa cấu hình số tài khoản ngân hàng nhận tiền.' });
  }

  await expireStaleBankDeposits();
  // Expire any previous pending QR of this user so each new QR has fresh data & timer
  await db.query(
    `UPDATE deposits SET status = 'expired', updated_at = NOW()
     WHERE user_id = $1 AND method = 'bank' AND status = 'pending'`,
    [req.user!.id]
  );

  const transferCode = `SM5${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const masked = `${bankName} • ${transferCode}`;
  const detailJson = JSON.stringify({
    bankName,
    bankBin,
    accountNo,
    accountName,
    transferCode,
  });

  const inserted = await db.queryOne<{ id: number; expires_at: string }>(
    `INSERT INTO deposits (user_id, method, amount, usd_amount, transfer_code, expires_at, detail_enc, detail_masked, status)
     VALUES ($1, 'bank', $2, NULL, $3, NOW() + INTERVAL '20 minutes', $4, $5, 'pending')
     RETURNING id, expires_at`,
    [req.user!.id, numAmount, transferCode, encryptSensitive(detailJson), masked]
  );

  res.status(201).json({
    ok: true,
    qr: {
      depositId: inserted!.id,
      bankName,
      bankBin,
      accountNo,
      accountName,
      amount: numAmount,
      transferCode,
      expiresAt: inserted!.expires_at,
      qrUrl: buildVietQrUrl(bankBin, accountNo, numAmount, transferCode, accountName),
    },
  });
});

app.post('/api/user/deposits/bank-qr/:id/expire', requireAuth, async (req: Request, res: Response) => {
  await db.query(
    `UPDATE deposits SET status = 'expired', updated_at = NOW()
     WHERE id = $1 AND user_id = $2 AND method = 'bank' AND status = 'pending'`,
    [Number(req.params.id), req.user!.id]
  );
  res.json({ ok: true });
});

// Optional SePay / Casso Webhook for automatic bank transfer confirmation
async function handleBankWebhook(req: Request, res: Response) {
  const settings = await getAllSettings();
  const expectedToken = (process.env.BANK_WEBHOOK_TOKEN || settings.bank_webhook_token || '').trim();
  if (!expectedToken) {
    return res.status(503).json({ error: 'Webhook ngân hàng chưa được cấu hình token.' });
  }
  const authHeader = String(req.headers.authorization || '');
  const tokenHeader = String(req.headers['x-webhook-token'] || req.headers['secure-token'] || '');
  const tokenQuery = String(req.query.token || '');
  const provided =
    tokenHeader ||
    authHeader.replace(/^Apikey\s+/i, '').replace(/^Bearer\s+/i, '').trim() ||
    tokenQuery.trim();
  const expectedBuf = Buffer.from(expectedToken, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (!provided || providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return res.status(401).json({ error: 'Webhook token không hợp lệ.' });
  }

  // Support both SePay single payload and Casso { data: [...] } batch payload
  const rawItems: Array<Record<string, unknown>> = Array.isArray(req.body?.data)
    ? req.body.data
    : [req.body ?? {}];

  const incomingTransfers = rawItems
    .filter((item) => {
      const tType = String(item?.transferType || '').toLowerCase();
      return !tType || tType === 'in';
    })
    .map((item) => ({
      content: String(item?.content || item?.description || '').toUpperCase(),
      transferAmount: Number(item?.transferAmount || item?.amount || 0),
    }))
    .filter((t) => t.content && Number.isFinite(t.transferAmount) && t.transferAmount > 0);

  if (incomingTransfers.length === 0) {
    return res.status(200).json({ ok: true, matched: false, reason: 'No incoming positive transfer' });
  }

  await expireStaleBankDeposits();
  const result = await db.withTransaction(async (tx) => {
    const { rows: candidates } = await tx.query<{
      id: number;
      user_id: number;
      amount: number;
      transfer_code: string;
    }>(
      `SELECT id, user_id, amount, transfer_code
       FROM deposits
       WHERE method = 'bank' AND status = 'pending' AND expires_at > NOW()
       FOR UPDATE`
    );

    const approvedIds: number[] = [];
    for (const txItem of incomingTransfers) {
      const idx = candidates.findIndex(
        (c) => c.transfer_code && txItem.content.includes(c.transfer_code.toUpperCase()) && txItem.transferAmount >= c.amount
      );
      if (idx === -1) continue;
      const [matched] = candidates.splice(idx, 1);

      await tx.query(
        `UPDATE deposits SET status = 'approved', admin_note = 'Tự động duyệt qua Webhook Ngân hàng', updated_at = NOW() WHERE id = $1`,
        [matched.id]
      );
      await tx.query(`UPDATE users SET balance = balance + $1 WHERE id = $2`, [matched.amount, matched.user_id]);
      const user = await tx.queryOne<{ balance: number }>(`SELECT balance FROM users WHERE id = $1`, [matched.user_id]);
      await tx.query(
        `INSERT INTO transactions (user_id, amount, note, balance_after) VALUES ($1, $2, $3, $4)`,
        [matched.user_id, matched.amount, `Nạp Ngân hàng (${matched.transfer_code})`, user!.balance]
      );
      approvedIds.push(matched.id);
    }

    return { matched: approvedIds.length > 0, depositIds: approvedIds };
  });

  res.json({ ok: true, ...result });
}

app.post('/api/webhooks/bank', handleBankWebhook);
app.post('/functions/v1/sepay-webhook', handleBankWebhook);

app.get('/api/user/service-orders', requireAuth, async (req: Request, res: Response) => {
  const { rows } = await db.query(
    `SELECT so.*, p.name AS product_name
     FROM service_orders so JOIN products p ON p.id = so.product_id
     WHERE so.user_id = $1 ORDER BY so.id DESC`,
    [req.user!.id]
  );
  res.json({ orders: rows });
});

app.get('/api/user/item-orders', requireAuth, async (req: Request, res: Response) => {
  const { rows: orders } = await db.query(
    `SELECT io.*, p.name AS product_name
     FROM item_orders io JOIN products p ON p.id = io.product_id
     WHERE io.user_id = $1 ORDER BY io.id DESC`,
    [req.user!.id]
  );
  const { rows: logs } = await db.query(
    `SELECT * FROM item_logs WHERE user_id = $1 ORDER BY id DESC`,
    [req.user!.id]
  );
  res.json({ orders, logs });
});

app.get('/api/user/rewards', requireAuth, async (req: Request, res: Response) => {
  const pool = req.query.pool as string | undefined;
  const { rows } = await db.query(
    `SELECT * FROM reward_withdrawals WHERE user_id = $1 ${pool ? 'AND pool_type = $2' : ''} ORDER BY id DESC`,
    pool ? [req.user!.id, pool] : [req.user!.id]
  );
  res.json({ withdrawals: rows });
});

app.post('/api/user/rewards', requireAuth, async (req: Request, res: Response) => {
  const { poolType, rewardName, targetInfo } = req.body ?? {};
  if (!['old_warehouse', 'game_reward'].includes(poolType)) {
    return res.status(400).json({ error: 'Loại kho thưởng không hợp lệ.' });
  }
  if (!rewardName || !targetInfo) {
    return res.status(400).json({ error: 'Vui lòng nhập phần thưởng và thông tin nhận.' });
  }
  await db.query(
    `INSERT INTO reward_withdrawals (user_id, pool_type, reward_name, target_info, status)
     VALUES ($1, $2, $3, $4, 'pending')`,
    [req.user!.id, poolType, String(rewardName).trim(), String(targetInfo).trim()]
  );
  res.status(201).json({ ok: true, message: 'Đã gửi yêu cầu rút thưởng, vui lòng chờ admin duyệt.' });
});

app.get('/api/user/affiliate', requireAuth, async (req: Request, res: Response) => {
  const { rows: referrals } = await db.query<{ id: number; username: string; created_at: string }>(
    `SELECT id, username, created_at FROM users WHERE referred_by = $1 ORDER BY id DESC`,
    [req.user!.id]
  );

  const { rows: payouts } = await db.query(
    `SELECT * FROM affiliate_payouts WHERE user_id = $1 ORDER BY id DESC`,
    [req.user!.id]
  );

  const settings = await getAllSettings();
  res.json({
    refCode: req.user!.ref_code,
    commissionBalance: req.user!.commission_balance,
    ratePercent: Number(settings.affiliate_rate_percent || 5),
    referrals: referrals.map((r) => ({ ...r, username: maskUsername(r.username) })),
    payouts,
  });
});

app.post('/api/user/affiliate/payout', requireAuth, async (req: Request, res: Response) => {
  const { amount, receiveInfo = 'Quy đổi về số dư shop' } = req.body ?? {};
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount < 20000) {
    return res.status(400).json({ error: 'Số tiền rút hoa hồng tối thiểu là 20.000 ₫.' });
  }
  try {
    const out = await db.withTransaction(async (tx) => {
      const u = await tx.queryOne<{ commission_balance: number }>(
        `SELECT commission_balance FROM users WHERE id = $1 FOR UPDATE`,
        [req.user!.id]
      );
      if (!u || u.commission_balance < numAmount) {
        return { status: 400, body: { error: 'Số dư hoa hồng không đủ.' } };
      }
      await tx.query(`UPDATE users SET commission_balance = commission_balance - $1 WHERE id = $2`, [
        numAmount,
        req.user!.id,
      ]);
      await tx.query(
        `INSERT INTO affiliate_payouts (user_id, amount, receive_info, status) VALUES ($1, $2, $3, 'pending')`,
        [req.user!.id, numAmount, String(receiveInfo).trim()]
      );
      return { status: 201, body: { ok: true, message: 'Đã gửi yêu cầu rút hoa hồng thành công.' } };
    });
    res.status(out.status).json(out.body);
  } catch {
    res.status(500).json({ error: 'Lỗi hệ thống.' });
  }
});

// ---------------- ADMIN ROUTES ----------------

app.get('/api/admin/overview', requireAdmin, async (_req: Request, res: Response) => {
  await ensureSiteVisitsTable();
  const [
    revRow,
    depRevRow,
    ordRow,
    usrRow,
    depRow,
    stkRow,
    { rows: orderMonthly },
    { rows: depositMonthly },
    { rows: visitMonthly },
    totalVisitRow,
    { rows: recentLogs },
  ] = await Promise.all([
    db.queryOne<{ s: string | number }>(`SELECT COALESCE(SUM(price), 0) AS s FROM orders WHERE status = 'completed'`),
    db.queryOne<{ s: string | number }>(`SELECT COALESCE(SUM(amount), 0) AS s FROM deposits WHERE status = 'approved'`),
    db.queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM orders`),
    db.queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM users`),
    db.queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM deposits WHERE status = 'pending'`),
    db.queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM stock_items WHERE status = 'available'`),
    db.query<{
      month_key: string;
      month_label: string;
      revenue: string | number;
      orders_count: string | number;
    }>(
      `SELECT
         TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month_key,
         TO_CHAR(DATE_TRUNC('month', created_at), 'MM/YYYY') AS month_label,
         COALESCE(SUM(price), 0) AS revenue,
         COUNT(*) AS orders_count
       FROM orders
       WHERE status = 'completed'
       GROUP BY DATE_TRUNC('month', created_at)
       ORDER BY DATE_TRUNC('month', created_at) DESC
       LIMIT 12`
    ),
    db.query<{
      month_key: string;
      month_label: string;
      deposit_total: string | number;
      deposit_count: string | number;
    }>(
      `SELECT
         TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month_key,
         TO_CHAR(DATE_TRUNC('month', created_at), 'MM/YYYY') AS month_label,
         COALESCE(SUM(amount), 0) AS deposit_total,
         COUNT(*) AS deposit_count
       FROM deposits
       WHERE status = 'approved'
       GROUP BY DATE_TRUNC('month', created_at)
       ORDER BY DATE_TRUNC('month', created_at) DESC
       LIMIT 12`
    ),
    db.query<{
      month_key: string;
      visits: string | number;
      unique_visitors: string | number;
    }>(
      `SELECT
         month_key,
         COALESCE(SUM(page_views), 0) AS visits,
         COUNT(DISTINCT visitor_hash) AS unique_visitors
       FROM site_visits
       GROUP BY month_key
       ORDER BY month_key DESC
       LIMIT 12`
    ),
    db.queryOne<{ total_visits: string | number }>(
      `SELECT COALESCE(SUM(page_views), 0) AS total_visits FROM site_visits`
    ),
    db.query(`SELECT * FROM admin_logs ORDER BY id DESC LIMIT 10`),
  ]);

  const monthlyMap = new Map<
    string,
    {
      monthKey: string;
      monthLabel: string;
      orderRevenue: number;
      orderCount: number;
      depositTotal: number;
      depositCount: number;
      visits: number;
      uniqueVisitors: number;
    }
  >();
  // Ensure the last 6 consecutive months always appear for month-over-month chart comparison
  const vnNow = new Date(Date.now() + 7 * 3600 * 1000);
  let curKey = '';
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth() - i, 1));
    const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
    if (i === 0) curKey = k;
    monthlyMap.set(k, {
      monthKey: k,
      monthLabel: label,
      orderRevenue: 0,
      orderCount: 0,
      depositTotal: 0,
      depositCount: 0,
      visits: 0,
      uniqueVisitors: 0,
    });
  }

  const getOrCreateMonthEntry = (key: string, fallbackLabel?: string) => {
    let entry = monthlyMap.get(key);
    if (!entry) {
      const [y, m] = key.split('-');
      entry = {
        monthKey: key,
        monthLabel: fallbackLabel || (y && m ? `${m}/${y}` : key),
        orderRevenue: 0,
        orderCount: 0,
        depositTotal: 0,
        depositCount: 0,
        visits: 0,
        uniqueVisitors: 0,
      };
      monthlyMap.set(key, entry);
    }
    return entry;
  };

  for (const r of orderMonthly) {
    const entry = getOrCreateMonthEntry(r.month_key, r.month_label);
    entry.orderRevenue = Number(r.revenue || 0);
    entry.orderCount = Number(r.orders_count || 0);
  }
  for (const r of depositMonthly) {
    const entry = getOrCreateMonthEntry(r.month_key, r.month_label);
    entry.depositTotal = Number(r.deposit_total || 0);
    entry.depositCount = Number(r.deposit_count || 0);
  }
  for (const r of visitMonthly) {
    const entry = getOrCreateMonthEntry(r.month_key);
    entry.visits = Number(r.visits || 0);
    entry.uniqueVisitors = Number(r.unique_visitors || 0);
  }

  const monthlyStats = Array.from(monthlyMap.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  const currentMonth = monthlyMap.get(curKey)!;

  res.json({
    totalRevenue: Number(revRow?.s || 0),
    totalApprovedDeposits: Number(depRevRow?.s || 0),
    currentMonthRevenue: currentMonth.orderRevenue,
    currentMonthDeposits: currentMonth.depositTotal,
    currentMonthVisits: currentMonth.visits,
    currentMonthUniqueVisitors: currentMonth.uniqueVisitors,
    totalVisits: Number(totalVisitRow?.total_visits || 0),
    monthlyStats,
    totalOrders: Number(ordRow?.c || 0),
    totalUsers: Number(usrRow?.c || 0),
    pendingDeposits: Number(depRow?.c || 0),
    availableStock: Number(stkRow?.c || 0),
    recentLogs,
  });
});

app.get('/api/admin/catalog', requireAdmin, async (_req: Request, res: Response) => {
  const { rows: groups } = await db.query(`SELECT * FROM groups ORDER BY sort ASC, id ASC`);
  const { rows: products } = await db.query(
    `SELECT p.*, g.name AS group_name,
      (SELECT COUNT(*) FROM stock_items s WHERE s.product_id = p.id AND s.status = 'available') AS available_stock,
      (SELECT COUNT(*) FROM stock_items s WHERE s.product_id = p.id AND s.status = 'sold') AS sold_stock
     FROM products p LEFT JOIN groups g ON g.id = p.group_id
     ORDER BY p.group_id ASC, p.sort ASC, p.id ASC`
  );
  res.json({ groups, products });
});

app.post('/api/admin/groups', requireAdmin, async (req: Request, res: Response) => {
  const { name, has_search = false, sort = 1 } = req.body ?? {};
  if (!name) return res.status(400).json({ error: 'Tên nhóm không được để trống.' });
  const r = await db.queryOne<{ id: number }>(
    `INSERT INTO groups (name, has_search, sort) VALUES ($1, $2, $3) RETURNING id`,
    [String(name).trim(), has_search ? 1 : 0, Number(sort) || 1]
  );
  await logAdmin(req.user!, 'CREATE_GROUP', String(r!.id), `Tạo nhóm "${name}"`);
  res.status(201).json({ id: r!.id });
});

app.put('/api/admin/groups/:id', requireAdmin, async (req: Request, res: Response) => {
  const { name, has_search = false, sort = 1 } = req.body ?? {};
  await db.query(`UPDATE groups SET name = $1, has_search = $2, sort = $3 WHERE id = $4`, [
    String(name).trim(),
    has_search ? 1 : 0,
    Number(sort) || 1,
    Number(req.params.id),
  ]);
  await logAdmin(req.user!, 'UPDATE_GROUP', String(req.params.id), `Cập nhật nhóm "${name}"`);
  res.json({ ok: true });
});

app.delete('/api/admin/groups/:id', requireAdmin, async (req: Request, res: Response) => {
  await db.query(`DELETE FROM groups WHERE id = $1`, [Number(req.params.id)]);
  await logAdmin(req.user!, 'DELETE_GROUP', String(req.params.id), 'Xóa nhóm sản phẩm');
  res.json({ ok: true });
});

app.post('/api/admin/products', requireAdmin, async (req: Request, res: Response) => {
  const {
    group_id,
    name,
    slug,
    price,
    original_price = 0,
    image = '/art/demo-acc.jpg',
    type = 'account_select',
    account_type_default = 'log',
    category_tag = 'type1',
    badge_text = '',
    can_change_password = true,
    description = '',
    active = true,
    sort = 1,
  } = req.body ?? {};
  if (!name || !group_id) return res.status(400).json({ error: 'Thiếu tên sản phẩm hoặc nhóm.' });
  let cleanSlug = slugify(slug || name);
  const dup = await db.queryOne(`SELECT id FROM products WHERE slug = $1`, [cleanSlug]);
  if (dup) cleanSlug = `${cleanSlug}-${Math.floor(100 + Math.random() * 899)}`;

  const r = await db.queryOne<{ id: number }>(
    `INSERT INTO products (group_id, name, slug, price, original_price, image, type, account_type_default, category_tag, badge_text, can_change_password, description, active, sort)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
    [
      Number(group_id),
      String(name).trim(),
      cleanSlug,
      Number(price) || 0,
      Number(original_price) || 0,
      String(image),
      type,
      account_type_default,
      category_tag,
      String(badge_text),
      can_change_password ? 1 : 0,
      String(description),
      active ? 1 : 0,
      Number(sort) || 1,
    ]
  );
  await logAdmin(req.user!, 'CREATE_PRODUCT', cleanSlug, `Tạo sản phẩm "${name}"`);
  res.status(201).json({ id: r!.id, slug: cleanSlug });
});

app.put('/api/admin/products/:id', requireAdmin, async (req: Request, res: Response) => {
  const {
    group_id,
    name,
    slug,
    price,
    original_price = 0,
    image,
    type,
    account_type_default = 'log',
    category_tag,
    badge_text = '',
    can_change_password = true,
    description = '',
    active = true,
    sort = 1,
  } = req.body ?? {};
  await db.query(
    `UPDATE products SET group_id=$1, name=$2, slug=$3, price=$4, original_price=$5, image=$6, type=$7, account_type_default=$8, category_tag=$9, badge_text=$10, can_change_password=$11, description=$12, active=$13, sort=$14 WHERE id=$15`,
    [
      Number(group_id),
      String(name).trim(),
      slugify(slug || name),
      Number(price) || 0,
      Number(original_price) || 0,
      String(image || '/art/demo-acc.jpg'),
      type,
      account_type_default,
      category_tag,
      String(badge_text),
      can_change_password ? 1 : 0,
      String(description),
      active ? 1 : 0,
      Number(sort) || 1,
      Number(req.params.id),
    ]
  );
  await logAdmin(req.user!, 'UPDATE_PRODUCT', String(req.params.id), `Sửa sản phẩm "${name}"`);
  res.json({ ok: true });
});

app.patch('/api/admin/products/:id/image', requireAdmin, async (req: Request, res: Response) => {
  const image = String(req.body?.image || '').trim();
  if (!image) return res.status(400).json({ error: 'Đường dẫn ảnh không được để trống.' });
  const updated = await db.queryOne<{ id: number; name: string }>(
    `UPDATE products SET image = $1 WHERE id = $2 RETURNING id, name`,
    [image, Number(req.params.id)]
  );
  if (!updated) return res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
  await logAdmin(req.user!, 'UPDATE_PRODUCT_IMAGE', String(updated.id), `Cập nhật ảnh mục "${updated.name}"`);
  res.json({ ok: true });
});

app.delete('/api/admin/products/:id', requireAdmin, async (req: Request, res: Response) => {
  await db.query(`DELETE FROM products WHERE id = $1`, [Number(req.params.id)]);
  await logAdmin(req.user!, 'DELETE_PRODUCT', String(req.params.id), 'Xóa sản phẩm');
  res.json({ ok: true });
});

function buildStockFilterWhere(opts: {
  productId?: number;
  sellerId?: number;
  status?: string;
  accountType?: string;
  checkStatus?: string;
  onlyAvailable?: boolean;
}) {
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (opts.onlyAvailable) {
    clauses.push(`s.status = 'available'`);
  } else if (opts.status && ['available', 'sold'].includes(opts.status)) {
    params.push(opts.status);
    clauses.push(`s.status = $${params.length}`);
  }
  if (opts.productId && opts.productId > 0) {
    params.push(opts.productId);
    clauses.push(`s.product_id = $${params.length}`);
  }
  if (opts.sellerId && opts.sellerId > 0) {
    params.push(opts.sellerId);
    clauses.push(`s.seller_id = $${params.length}`);
  }
  if (opts.accountType && ['reg', 'log', 'tui_mu'].includes(opts.accountType)) {
    params.push(opts.accountType);
    clauses.push(`s.account_type = $${params.length}`);
  }
  if (opts.checkStatus === 'UNCHECKED') {
    clauses.push(`(s.check_status = '' OR s.check_status IS NULL)`);
  } else if (opts.checkStatus) {
    params.push(opts.checkStatus);
    clauses.push(`s.check_status = $${params.length}`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return { where, params };
}

function stockMatchesQuery(
  row: {
    item_code?: unknown;
    data_plain: string;
    product_name?: unknown;
    seller_username?: unknown;
    note?: unknown;
    check_message?: unknown;
  },
  qLower: string
): boolean {
  if (!qLower) return true;
  const haystacks = [
    String(row.item_code || ''),
    row.data_plain,
    String(row.product_name || ''),
    String(row.seller_username || ''),
    String(row.note || ''),
    String(row.check_message || ''),
  ];
  return haystacks.some((h) => h.toLowerCase().includes(qLower));
}

async function queryAvailableStockIds(opts: {
  productId?: number;
  sellerId?: number;
  accountType?: string;
  checkStatus?: string;
  q?: string;
}): Promise<number[]> {
  const { where, params } = buildStockFilterWhere({ ...opts, onlyAvailable: true });
  const qLower = String(opts.q || '').trim().toLowerCase().replace(/^#/, '');
  if (!qLower) {
    const { rows } = await db.query<{ id: number }>(
      `SELECT s.id
       FROM stock_items s
       ${where}
       ORDER BY (CASE WHEN COALESCE(s.check_status, '') = '' THEN 0 ELSE 1 END) ASC, s.id DESC`,
      params
    );
    return rows.map((r) => r.id);
  }

  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT s.id, s.item_code, s.data_enc, s.note, s.check_message, p.name AS product_name, u.username AS seller_username
     FROM stock_items s
     JOIN products p ON p.id = s.product_id
     LEFT JOIN users u ON u.id = s.seller_id
     ${where}
     ORDER BY (CASE WHEN COALESCE(s.check_status, '') = '' THEN 0 ELSE 1 END) ASC, s.id DESC`,
    params
  );
  return rows
    .filter((r) =>
      stockMatchesQuery(
        {
          ...r,
          data_plain: decryptSensitive(String(r.data_enc || '')),
        },
        qLower
      )
    )
    .map((r) => Number(r.id));
}

async function queryPaginatedStock(opts: {
  productId?: number;
  sellerId?: number;
  status?: string;
  accountType?: string;
  checkStatus?: string;
  q?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, Number(opts.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(opts.limit) || 30));
  const { where, params } = buildStockFilterWhere(opts);
  const qLower = String(opts.q || '').trim().toLowerCase().replace(/^#/, '');

  if (qLower) {
    const { rows: allRows } = await db.query<Record<string, unknown>>(
      `SELECT s.*, p.name AS product_name, u.username AS seller_username
       FROM stock_items s
       JOIN products p ON p.id = s.product_id
       LEFT JOIN users u ON u.id = s.seller_id
       ${where}
       ORDER BY s.id DESC`,
      params
    );
    const matched = allRows
      .map((i) => ({
        ...i,
        data_plain: decryptSensitive(String(i.data_enc || '')),
        data_enc: undefined,
      }))
      .filter((row) => stockMatchesQuery(row, qLower));

    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;
    return {
      items: matched.slice(offset, offset + limit),
      total,
      page: safePage,
      limit,
      totalPages,
    };
  }

  const offset = (page - 1) * limit;
  const [countRow, { rows: items }] = await Promise.all([
    db.queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM stock_items s ${where}`, params),
    db.query<Record<string, unknown>>(
      `SELECT s.*, p.name AS product_name, u.username AS seller_username
       FROM stock_items s
       JOIN products p ON p.id = s.product_id
       LEFT JOIN users u ON u.id = s.seller_id
       ${where}
       ORDER BY s.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  const total = Number(countRow?.c || 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items: items.map((i) => ({
      ...i,
      data_plain: decryptSensitive(String(i.data_enc)),
      data_enc: undefined,
    })),
    total,
    page,
    limit,
    totalPages,
  };
}

// Stock Management (Full 5 fields: tài khoản|mật khẩu, ảnh, loại [reg, log, tui_mu], giá, Ghi chú)
app.get('/api/admin/stock/:productId/available-ids', requireAdmin, async (req: Request, res: Response) => {
  const ids = await queryAvailableStockIds({
    productId: Number(req.params.productId),
    accountType: String(req.query.accountType || ''),
    checkStatus: String(req.query.checkStatus || ''),
    q: String(req.query.q || ''),
  });
  res.json({ ids, total: ids.length });
});

app.get('/api/admin/stock/:productId', requireAdmin, async (req: Request, res: Response) => {
  const result = await queryPaginatedStock({
    productId: Number(req.params.productId),
    status: String(req.query.status || ''),
    accountType: String(req.query.accountType || ''),
    checkStatus: String(req.query.checkStatus || ''),
    q: String(req.query.q || ''),
    page: Number(req.query.page || 1),
    limit: Number(req.query.limit || 30),
  });
  res.json(result);
});

const DEFAULT_STOCK_NOTE =
  'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại';

app.post('/api/admin/stock/create', requireAdmin, async (req: Request, res: Response) => {
  const {
    productId,
    credentials,
    previewImage = '/art/demo-acc.jpg',
    accountType = 'log',
    price,
    note = '',
    rankInfo = 'Cao Thủ',
    skinsCount = 100,
    championsCount = 100,
  } = req.body ?? {};
  if (!credentials || !String(credentials).includes('|')) {
    return res.status(400).json({ error: 'Vui lòng nhập tài khoản theo định dạng: tài khoản|mật khẩu' });
  }
  if (!['reg', 'log', 'tui_mu'].includes(accountType)) {
    return res.status(400).json({ error: 'Loại tài khoản phải là reg, log hoặc tui_mu.' });
  }
  const numPrice = Number(price);
  if (!Number.isFinite(numPrice) || numPrice <= 0) {
    return res.status(400).json({ error: 'Giá tài khoản phải lớn hơn 0.' });
  }
  const resolvedNote = String(note || '').trim() || DEFAULT_STOCK_NOTE;

  const itemCode = String(Math.floor(10000000 + Math.random() * 89999999));
  const r = await db.queryOne<{ id: number }>(
    `INSERT INTO stock_items (product_id, item_code, account_type, label, rank_info, skins_count, champions_count, price, data_enc, preview_image, note, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'available') RETURNING id`,
    [
      Number(productId),
      itemCode,
      accountType,
      `Tài khoản #${itemCode}`,
      String(rankInfo),
      Number(skinsCount) || 0,
      Number(championsCount) || 0,
      numPrice,
      encryptSensitive(String(credentials).trim()),
      String(previewImage || '/art/demo-acc.jpg').trim(),
      resolvedNote,
    ]
  );
  await logAdmin(req.user!, 'CREATE_STOCK_ACC', `#${itemCode}`, `Thêm acc ${accountType} giá ${numPrice} ₫`);
  res.status(201).json({ id: r!.id, itemCode });
});

app.post('/api/admin/stock/bulk', requireAdmin, async (req: Request, res: Response) => {
  const {
    productId,
    lines,
    accountType = 'log',
    price,
    previewImage = '/art/demo-acc.jpg',
    note = '',
    rankInfo = 'Cao Thủ',
    skinsCount = 30,
    championsCount = 50,
  } = req.body ?? {};
  const rawLines = String(lines || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.includes('|'));
  if (!rawLines.length) {
    return res.status(400).json({ error: 'Vui lòng nhập ít nhất 1 dòng tài khoản|mật khẩu hợp lệ (có dấu |).' });
  }
  if (!['reg', 'log', 'tui_mu'].includes(accountType)) {
    return res.status(400).json({ error: 'Loại phải là reg, log hoặc tui_mu.' });
  }
  const numPrice = Number(price);
  if (!Number.isFinite(numPrice) || numPrice <= 0) {
    return res.status(400).json({ error: 'Giá tài khoản phải lớn hơn 0.' });
  }
  const resolvedNote = String(note || '').trim() || DEFAULT_STOCK_NOTE;

  let count = 0;
  await db.withTransaction(async (tx) => {
    for (const line of rawLines) {
      count += 1;
      const itemCode = String(Math.floor(10000000 + Math.random() * 89999999));
      await tx.query(
        `INSERT INTO stock_items (product_id, item_code, account_type, label, rank_info, skins_count, champions_count, price, data_enc, preview_image, note, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'available')`,
        [
          Number(productId),
          itemCode,
          accountType,
          `Tài khoản #${itemCode}`,
          String(rankInfo),
          Number(skinsCount) || 0,
          Number(championsCount) || 0,
          numPrice,
          encryptSensitive(line),
          String(previewImage || '/art/demo-acc.jpg'),
          resolvedNote,
        ]
      );
    }
  });

  await logAdmin(req.user!, 'BULK_IMPORT_STOCK', String(productId), `Nhập ${count} tài khoản (${accountType})`);
  res.status(201).json({ ok: true, count });
});

app.put('/api/admin/stock/:id', requireAdmin, async (req: Request, res: Response) => {
  const { credentials, previewImage, accountType, price, note } = req.body ?? {};
  const id = Number(req.params.id);
  const existing = await db.queryOne<{ status: string; data_enc: string }>(
    `SELECT status, data_enc FROM stock_items WHERE id = $1`,
    [id]
  );
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  if (existing.status === 'sold') {
    return res.status(400).json({ error: 'Không thể sửa tài khoản đã bán.' });
  }
  const cleanCreds = String(credentials).trim();
  const credsChanged = decryptSensitive(existing.data_enc) !== cleanCreds;
  await db.query(
    credsChanged
      ? `UPDATE stock_items SET data_enc = $1, preview_image = $2, account_type = $3, price = $4, note = $5, check_status = '', check_message = '', checked_at = NULL WHERE id = $6`
      : `UPDATE stock_items SET data_enc = $1, preview_image = $2, account_type = $3, price = $4, note = $5 WHERE id = $6`,
    [
      encryptSensitive(cleanCreds),
      String(previewImage || '/art/demo-acc.jpg'),
      String(accountType || 'log'),
      Number(price) || 0,
      String(note || ''),
      id,
    ]
  );
  await logAdmin(req.user!, 'UPDATE_STOCK_ACC', `#${id}`, `Cập nhật acc loại ${accountType}, giá ${price}`);
  res.json({ ok: true });
});

// Global serialized queue + random jitter (1.5s - 2.7s) for Garena TCP FAST check without proxy
let fastCheckQueueTail: Promise<void> = Promise.resolve();
let lastFastCheckFinishedAt = 0;

function enqueueFastCheckTask<T>(task: () => Promise<T>, minDelayMs = 2000): Promise<T> {
  const run = async (): Promise<T> => {
    const jitter = minDelayMs >= 2000 ? Math.floor(Math.random() * 250) : Math.floor(Math.random() * 1200);
    const gap = Math.max(minDelayMs, 1200) + jitter;
    const wait = lastFastCheckFinishedAt > 0 ? lastFastCheckFinishedAt + gap - Date.now() : 0;
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
    try {
      return await task();
    } finally {
      lastFastCheckFinishedAt = Date.now();
    }
  };
  const next = fastCheckQueueTail.then(run, run);
  fastCheckQueueTail = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

// Check nhanh 1 tài khoản trong kho (chế độ FAST Gateway 1001/1003, Direct không proxy)
app.post('/api/admin/stock/:id/check', requireAdmin, async (req: Request, res: Response) => {
  const checkRate = checkRateLimit(`fastcheck-user:${req.user!.id}`, 20, 60 * 1000);
  if (!checkRate.allowed) {
    return res.status(429).json({
      error: `Bạn check nhanh quá liên tục. Vui lòng đợi ${checkRate.retryAfterSec} giây để tránh bị khóa IP.`,
    });
  }
  const id = Number(req.params.id);
  const row = await db.queryOne<{ id: number; item_code: string; data_enc: string; status: string }>(
    `SELECT id, item_code, data_enc, status FROM stock_items WHERE id = $1`,
    [id]
  );
  if (!row) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  if (row.status === 'sold') {
    return res.status(400).json({ error: 'Không thể check tài khoản đã bán.' });
  }

  const credentials = decryptSensitive(row.data_enc);
  const { checkGarenaAccountFast } = await import('./fastChecker.ts');
  const result = await enqueueFastCheckTask(() => checkGarenaAccountFast(credentials, 12000), 1200);

  await db.query(
    `UPDATE stock_items SET check_status = $1, check_message = $2, checked_at = NOW() WHERE id = $3`,
    [result.status, result.message, row.id]
  );
  await logAdmin(req.user!, 'FAST_CHECK_STOCK', `#${row.item_code}`, `${result.status}: ${result.message}`);

  res.json({
    ok: true,
    id: row.id,
    itemCode: row.item_code,
    check_status: result.status,
    check_message: result.message,
    checked_at: new Date().toISOString(),
    result,
  });
});

async function runBatchFastCheck(
  rows: Array<{ id: number; item_code: string; data_enc: string }>,
  waitMs: number
) {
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

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const credentials = decryptSensitive(row.data_enc);
    const result = await enqueueFastCheckTask(
      () => checkGarenaAccountFast(credentials, 12000),
      Math.max(waitMs, 1500)
    );

    await db.query(
      `UPDATE stock_items SET check_status = $1, check_message = $2, checked_at = NOW() WHERE id = $3`,
      [result.status, result.message, row.id]
    );

    results.push({
      id: row.id,
      itemCode: row.item_code,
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
    checkedCount: results.length,
    totalSelected: rows.length,
    liveCount: results.filter((r) => r.check_status === 'LIVE').length,
    stoppedEarly,
    stopReason,
    results,
  };
}

// Check nhanh hàng loạt tài khoản trong kho (tuần tự 1 luồng qua hàng đợi, mặc định delay 2000ms/acc, tự ngắt nếu dính 105/159)
app.post('/api/admin/stock/check-batch', requireAdmin, async (req: Request, res: Response) => {
  const batchRate = checkRateLimit(`fastcheck-batch-user:${req.user!.id}`, 15, 60 * 1000);
  if (!batchRate.allowed) {
    return res.status(429).json({
      error: `Bạn chạy check hàng loạt quá nhanh. Vui lòng đợi ${batchRate.retryAfterSec} giây.`,
    });
  }
  const { productId = 0, ids, limit = 10, delayMs = 2000 } = req.body ?? {};
  const maxBatch = Math.min(Math.max(Number(limit) || 10, 1), 20);
  const waitMs = Math.min(Math.max(Number(delayMs) || 2000, 500), 10000);

  let rows: Array<{ id: number; item_code: string; data_enc: string }>;
  if (Array.isArray(ids) && ids.length > 0) {
    const cleanIds = ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 20);
    if (!cleanIds.length) return res.status(400).json({ error: 'Danh sách ID không hợp lệ.' });
    const resRows = await db.query<{ id: number; item_code: string; data_enc: string }>(
      `SELECT id, item_code, data_enc FROM stock_items WHERE status = 'available' AND id = ANY($1::int[]) ORDER BY id DESC`,
      [cleanIds]
    );
    rows = resRows.rows;
  } else {
    const pid = Number(productId) || 0;
    const resRows = await db.query<{ id: number; item_code: string; data_enc: string }>(
      pid > 0
        ? `SELECT id, item_code, data_enc FROM stock_items WHERE status = 'available' AND product_id = $1 ORDER BY id DESC LIMIT $2`
        : `SELECT id, item_code, data_enc FROM stock_items WHERE status = 'available' ORDER BY id DESC LIMIT $1`,
      pid > 0 ? [pid, maxBatch] : [maxBatch]
    );
    rows = resRows.rows;
  }

  if (!rows.length) {
    return res.status(400).json({ error: 'Không có tài khoản khả dụng nào để check.' });
  }

  const batchOut = await runBatchFastCheck(rows, waitMs);
  await logAdmin(
    req.user!,
    'FAST_CHECK_BATCH',
    `product:${Number(productId) || 0}`,
    `Check ${batchOut.checkedCount}/${batchOut.totalSelected} acc (LIVE: ${batchOut.liveCount})${batchOut.stoppedEarly ? ' [DỪNG SỚM 105/159]' : ''}`
  );

  res.json({ ok: true, ...batchOut });
});

app.delete('/api/admin/stock/:id', requireAdmin, async (req: Request, res: Response) => {
  const row = await db.queryOne<{ status: string }>(`SELECT status FROM stock_items WHERE id = $1`, [
    Number(req.params.id),
  ]);
  if (row?.status === 'sold') {
    return res.status(400).json({ error: 'Không thể xóa mục kho đã bán để giữ lịch sử đơn hàng.' });
  }
  await db.query(`DELETE FROM stock_items WHERE id = $1`, [Number(req.params.id)]);
  await logAdmin(req.user!, 'DELETE_STOCK', String(req.params.id), 'Xóa mục kho chưa bán');
  res.json({ ok: true });
});

// Deposits Management & Searchable History
app.get('/api/admin/deposits', requireAdmin, async (req: Request, res: Response) => {
  await expireStaleBankDeposits();
  const status = String(req.query.status || '').trim();
  const method = String(req.query.method || '').trim();
  const q = String(req.query.q || '').trim();
  const fromDate = String(req.query.from || '').trim();
  const toDate = String(req.query.to || '').trim();

  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (status) {
    params.push(status);
    clauses.push(`d.status = $${params.length}`);
  }
  if (method) {
    params.push(method);
    clauses.push(`d.method = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    const p = `$${params.length}`;
    clauses.push(`(u.username ILIKE ${p} OR d.transfer_code ILIKE ${p} OR d.detail_masked ILIKE ${p})`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
    params.push(fromDate);
    clauses.push(`(d.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= $${params.length}::date`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    params.push(toDate);
    clauses.push(`(d.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date <= $${params.length}::date`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT d.*, u.username FROM deposits d JOIN users u ON u.id = d.user_id ${where} ORDER BY d.id DESC`,
    params
  );

  const filteredTotalAmount = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const approvedTotalAmount = rows
    .filter((r) => r.status === 'approved')
    .reduce((sum, r) => sum + Number(r.amount || 0), 0);

  res.json({
    deposits: rows.map((r) => ({
      ...r,
      detail_plain: decryptSensitive(String(r.detail_enc)),
      detail_enc: undefined,
    })),
    summary: {
      totalCount: rows.length,
      filteredTotalAmount,
      approvedTotalAmount,
    },
  });
});

app.post('/api/admin/deposits/:id/decision', requireAdmin, async (req: Request, res: Response) => {
  const { decision, adminNote = '' } = req.body ?? {};
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Trạng thái duyệt không hợp lệ.' });
  }

  try {
    const out = await db.withTransaction(async (tx) => {
      const dep = await tx.queryOne<{ id: number; user_id: number; method: string; amount: number; status: string }>(
        `SELECT * FROM deposits WHERE id = $1 FOR UPDATE`,
        [Number(req.params.id)]
      );
      if (!dep) return { status: 404, body: { error: 'Không tìm thấy yêu cầu nạp.' } };
      const canProcess = dep.status === 'pending' || (dep.method === 'bank' && dep.status === 'expired' && decision === 'approved');
      if (!canProcess) return { status: 400, body: { error: 'Yêu cầu nạp này đã được xử lý trước đó.' } };

      await tx.query(
        `UPDATE deposits SET status = $1, admin_note = $2, updated_at = NOW() WHERE id = $3`,
        [decision, String(adminNote), dep.id]
      );

      if (decision === 'approved') {
        await tx.query(`UPDATE users SET balance = balance + $1 WHERE id = $2`, [dep.amount, dep.user_id]);
        const user = await tx.queryOne<{ balance: number }>(`SELECT balance FROM users WHERE id = $1`, [dep.user_id]);
        const methodLabel =
          dep.method === 'bank' ? 'Ngân hàng' : dep.method === 'card' ? 'Thẻ cào' : 'Perfect Money';
        await tx.query(
          `INSERT INTO transactions (user_id, amount, note, balance_after) VALUES ($1, $2, $3, $4)`,
          [dep.user_id, dep.amount, `Duyệt nạp ${methodLabel} #${dep.id}`, user!.balance]
        );
      }
      await tx.query(
        `INSERT INTO admin_logs (admin_id, admin_username, action, target, detail) VALUES ($1, $2, $3, $4, $5)`,
        [
          req.user!.id,
          req.user!.username,
          decision === 'approved' ? 'APPROVE_DEPOSIT' : 'REJECT_DEPOSIT',
          `#${dep.id}`,
          `${decision} ${dep.amount.toLocaleString('vi-VN')} ₫`,
        ]
      );
      return { status: 200, body: { ok: true } };
    });
    res.status(out.status).json(out.body);
  } catch {
    res.status(500).json({ error: 'Lỗi khi xử lý yêu cầu nạp.' });
  }
});

// Users Management
app.get('/api/admin/users', requireAdmin, async (req: Request, res: Response) => {
  const q = String(req.query.q || '').trim();
  const { rows } = q
    ? await db.query(
        `SELECT id, username, email, balance, commission_balance, role, ref_code, status, created_at
         FROM users WHERE username ILIKE $1 OR email ILIKE $1 ORDER BY id DESC`,
        [`%${q}%`]
      )
    : await db.query(
        `SELECT id, username, email, balance, commission_balance, role, ref_code, status, created_at
         FROM users ORDER BY id DESC`
      );
  res.json({ users: rows });
});

app.post('/api/admin/users/:id/adjust-balance', requireAdmin, async (req: Request, res: Response) => {
  const { delta, reason = 'Admin điều chỉnh số dư' } = req.body ?? {};
  const numDelta = Number(delta);
  if (!Number.isFinite(numDelta) || numDelta === 0) {
    return res.status(400).json({ error: 'Số tiền điều chỉnh phải khác 0.' });
  }
  try {
    const out = await db.withTransaction(async (tx) => {
      const user = await tx.queryOne<{ id: number; username: string; balance: number }>(
        `SELECT id, username, balance FROM users WHERE id = $1 FOR UPDATE`,
        [Number(req.params.id)]
      );
      if (!user) return { status: 404, body: { error: 'Không tìm thấy người dùng.' } };
      const nextBalance = Math.max(0, user.balance + numDelta);
      await tx.query(`UPDATE users SET balance = $1 WHERE id = $2`, [nextBalance, user.id]);
      await tx.query(
        `INSERT INTO transactions (user_id, amount, note, balance_after) VALUES ($1, $2, $3, $4)`,
        [user.id, numDelta, `${reason} (bởi ${req.user!.username})`, nextBalance]
      );
      await tx.query(
        `INSERT INTO admin_logs (admin_id, admin_username, action, target, detail) VALUES ($1, $2, 'ADJUST_BALANCE', $3, $4)`,
        [req.user!.id, req.user!.username, user.username, `${numDelta > 0 ? '+' : ''}${numDelta} ₫ (${reason})`]
      );
      return { status: 200, body: { ok: true, balance: nextBalance } };
    });
    res.status(out.status).json(out.body);
  } catch {
    res.status(500).json({ error: 'Lỗi điều chỉnh số dư.' });
  }
});

app.post('/api/admin/users/:id/toggle-status', requireAdmin, async (req: Request, res: Response) => {
  const uid = Number(req.params.id);
  if (uid === req.user!.id) return res.status(400).json({ error: 'Không thể tự khóa tài khoản của chính mình.' });
  const user = await db.queryOne<{ username: string; status: 'active' | 'locked' }>(
    `SELECT username, status FROM users WHERE id = $1`,
    [uid]
  );
  if (!user) return res.status(404).json({ error: 'Không tìm thấy user.' });
  const next = user.status === 'active' ? 'locked' : 'active';
  await db.query(`UPDATE users SET status = $1 WHERE id = $2`, [next, uid]);
  await logAdmin(req.user!, 'TOGGLE_USER_STATUS', user.username, `Đổi trạng thái thành ${next}`);
  res.json({ ok: true, status: next });
});

app.post('/api/admin/users/:id/role', requireAdmin, async (req: Request, res: Response) => {
  const uid = Number(req.params.id);
  const nextRole = String(req.body?.role || '').trim();
  if (!['member', 'ctv'].includes(nextRole)) {
    return res.status(400).json({ error: 'Vai trò chỉ có thể chuyển giữa Thành viên (member) và Cộng tác viên (ctv).' });
  }
  if (uid === req.user!.id) {
    return res.status(400).json({ error: 'Không thể tự thay đổi vai trò của tài khoản Admin đang đăng nhập.' });
  }
  const target = await db.queryOne<{ id: number; username: string; role: string }>(
    `SELECT id, username, role FROM users WHERE id = $1`,
    [uid]
  );
  if (!target) return res.status(404).json({ error: 'Không tìm thấy người dùng.' });
  if (target.role === 'admin') {
    return res.status(400).json({ error: 'Không thể hạ quyền tài khoản Admin khác qua nút này.' });
  }
  await db.query(`UPDATE users SET role = $1 WHERE id = $2`, [nextRole, uid]);
  await logAdmin(req.user!, 'CHANGE_USER_ROLE', target.username, `Đổi vai trò ${target.role} -> ${nextRole}`);
  res.json({ ok: true, role: nextRole });
});

app.get('/api/admin/users/:id/detail', requireAdmin, async (req: Request, res: Response) => {
  const uid = Number(req.params.id);
  const user = await db.queryOne<Record<string, unknown>>(
    `SELECT id, username, email, balance, commission_balance, role, ref_code, referred_by, status, created_at
     FROM users WHERE id = $1`,
    [uid]
  );
  if (!user) return res.status(404).json({ error: 'Không tìm thấy người dùng.' });

  const { rows: orders } = await db.query(
    `SELECT o.id, o.order_code, o.price, o.status, o.created_at, p.name AS product_name, s.item_code
     FROM orders o
     JOIN products p ON p.id = o.product_id
     LEFT JOIN stock_items s ON s.id = o.stock_item_id
     WHERE o.user_id = $1
     ORDER BY o.id DESC LIMIT 30`,
    [uid]
  );

  const { rows: deposits } = await db.query(
    `SELECT id, method, amount, transfer_code, status, created_at
     FROM deposits WHERE user_id = $1 ORDER BY id DESC LIMIT 30`,
    [uid]
  );

  const ctvSummary = await db.queryOne<{
    available_count: string | number;
    sold_count: string | number;
    total_sale_revenue: string | number;
    total_payout: string | number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM stock_items WHERE seller_id = $1 AND status = 'available') AS available_count,
       (SELECT COUNT(*) FROM orders WHERE seller_id = $1 AND status = 'completed') AS sold_count,
       (SELECT COALESCE(SUM(price), 0) FROM orders WHERE seller_id = $1 AND status = 'completed') AS total_sale_revenue,
       (SELECT COALESCE(SUM(seller_payout), 0) FROM orders WHERE seller_id = $1 AND status = 'completed') AS total_payout`,
    [uid]
  );

  const { rows: ctvSales } = await db.query(
    `SELECT o.id, o.order_code, o.price AS sale_price, o.seller_payout, o.created_at,
            u.username AS buyer_username, p.name AS product_name, s.item_code, s.account_type
     FROM orders o
     JOIN users u ON u.id = o.user_id
     JOIN products p ON p.id = o.product_id
     LEFT JOIN stock_items s ON s.id = o.stock_item_id
     WHERE o.seller_id = $1 AND o.status = 'completed'
     ORDER BY o.id DESC LIMIT 30`,
    [uid]
  );

  res.json({
    user,
    orders,
    deposits,
    ctvStats: {
      availableCount: Number(ctvSummary?.available_count || 0),
      soldCount: Number(ctvSummary?.sold_count || 0),
      totalSaleRevenue: Number(ctvSummary?.total_sale_revenue || 0),
      totalPayout: Number(ctvSummary?.total_payout || 0),
      recentSales: ctvSales,
    },
  });
});

// Admin Collaborator (CTV) Revenue & Management Overview
app.get('/api/admin/ctv', requireAdmin, async (_req: Request, res: Response) => {
  const { rows: ctvs } = await db.query<{
    id: number;
    username: string;
    email: string;
    status: string;
    balance: number;
    created_at: string;
    available_count: string | number;
    sold_count: string | number;
    total_sale_revenue: string | number;
    total_payout: string | number;
    current_month_sale_revenue: string | number;
    current_month_payout: string | number;
  }>(
    `SELECT u.id, u.username, u.email, u.status, u.balance, u.created_at,
       (SELECT COUNT(*) FROM stock_items s WHERE s.seller_id = u.id AND s.status = 'available') AS available_count,
       (SELECT COUNT(*) FROM orders o WHERE o.seller_id = u.id AND o.status = 'completed') AS sold_count,
       (SELECT COALESCE(SUM(o.price), 0) FROM orders o WHERE o.seller_id = u.id AND o.status = 'completed') AS total_sale_revenue,
       (SELECT COALESCE(SUM(o.seller_payout), 0) FROM orders o WHERE o.seller_id = u.id AND o.status = 'completed') AS total_payout,
       (SELECT COALESCE(SUM(o.price), 0) FROM orders o WHERE o.seller_id = u.id AND o.status = 'completed' AND DATE_TRUNC('month', o.created_at) = DATE_TRUNC('month', NOW())) AS current_month_sale_revenue,
       (SELECT COALESCE(SUM(o.seller_payout), 0) FROM orders o WHERE o.seller_id = u.id AND o.status = 'completed' AND DATE_TRUNC('month', o.created_at) = DATE_TRUNC('month', NOW())) AS current_month_payout
     FROM users u
     WHERE u.role = 'ctv' OR EXISTS (SELECT 1 FROM stock_items s WHERE s.seller_id = u.id) OR EXISTS (SELECT 1 FROM orders o WHERE o.seller_id = u.id)
     ORDER BY total_sale_revenue DESC, u.id DESC`
  );

  const { rows: monthlyRaw } = await db.query<{
    month_key: string;
    month_label: string;
    sold_count: string | number;
    sale_revenue: string | number;
    seller_payout: string | number;
  }>(
    `SELECT
       TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month_key,
       TO_CHAR(DATE_TRUNC('month', created_at), 'MM/YYYY') AS month_label,
       COUNT(*) AS sold_count,
       COALESCE(SUM(price), 0) AS sale_revenue,
       COALESCE(SUM(seller_payout), 0) AS seller_payout
     FROM orders
     WHERE seller_id IS NOT NULL AND status = 'completed'
     GROUP BY DATE_TRUNC('month', created_at)
     ORDER BY DATE_TRUNC('month', created_at) DESC
     LIMIT 12`
  );

  const { rows: recentSales } = await db.query(
    `SELECT o.id, o.order_code, o.price AS sale_price, o.seller_payout,
            (o.price - o.seller_payout) AS shop_fee, o.created_at,
            ctv.id AS seller_id, ctv.username AS ctv_username,
            buyer.id AS buyer_id, buyer.username AS buyer_username,
            p.name AS product_name, s.item_code, s.account_type
     FROM orders o
     JOIN users ctv ON ctv.id = o.seller_id
     JOIN users buyer ON buyer.id = o.user_id
     JOIN products p ON p.id = o.product_id
     LEFT JOIN stock_items s ON s.id = o.stock_item_id
     WHERE o.seller_id IS NOT NULL AND o.status = 'completed'
     ORDER BY o.id DESC LIMIT 100`
  );

  const totals = ctvs.reduce(
    (acc, r) => {
      acc.totalAvailable += Number(r.available_count || 0);
      acc.totalSold += Number(r.sold_count || 0);
      acc.totalSaleRevenue += Number(r.total_sale_revenue || 0);
      acc.totalPayout += Number(r.total_payout || 0);
      return acc;
    },
    { totalAvailable: 0, totalSold: 0, totalSaleRevenue: 0, totalPayout: 0 }
  );

  res.json({
    summary: {
      totalCtvs: ctvs.length,
      ...totals,
      totalShopFee: totals.totalSaleRevenue - totals.totalPayout,
    },
    ctvs: ctvs.map((c) => ({
      ...c,
      available_count: Number(c.available_count || 0),
      sold_count: Number(c.sold_count || 0),
      total_sale_revenue: Number(c.total_sale_revenue || 0),
      total_payout: Number(c.total_payout || 0),
      current_month_sale_revenue: Number(c.current_month_sale_revenue || 0),
      current_month_payout: Number(c.current_month_payout || 0),
    })),
    monthlyStats: monthlyRaw.map((m) => ({
      monthKey: m.month_key,
      monthLabel: m.month_label,
      soldCount: Number(m.sold_count || 0),
      saleRevenue: Number(m.sale_revenue || 0),
      sellerPayout: Number(m.seller_payout || 0),
      shopFee: Number(m.sale_revenue || 0) - Number(m.seller_payout || 0),
    })),
    recentSales,
  });
});

// Orders Management
app.get('/api/admin/orders', requireAdmin, async (_req: Request, res: Response) => {
  const { rows: accountOrders } = await db.query(
    `SELECT o.*, u.username, p.name AS product_name
     FROM orders o JOIN users u ON u.id = o.user_id JOIN products p ON p.id = o.product_id
     ORDER BY o.id DESC LIMIT 100`
  );
  const { rows: serviceOrders } = await db.query(
    `SELECT so.*, u.username, p.name AS product_name
     FROM service_orders so JOIN users u ON u.id = so.user_id JOIN products p ON p.id = so.product_id
     ORDER BY so.id DESC LIMIT 100`
  );
  const { rows: itemOrders } = await db.query(
    `SELECT io.*, u.username, p.name AS product_name
     FROM item_orders io JOIN users u ON u.id = io.user_id JOIN products p ON p.id = io.product_id
     ORDER BY io.id DESC LIMIT 100`
  );
  res.json({ accountOrders, serviceOrders, itemOrders });
});

app.post('/api/admin/service-orders/:id/status', requireAdmin, async (req: Request, res: Response) => {
  const { status, adminNote = '' } = req.body ?? {};
  await db.query(`UPDATE service_orders SET status = $1, admin_note = $2 WHERE id = $3`, [
    String(status),
    String(adminNote),
    Number(req.params.id),
  ]);
  await logAdmin(req.user!, 'UPDATE_SERVICE_ORDER', `#${req.params.id}`, `Trạng thái -> ${status}`);
  res.json({ ok: true });
});

app.post('/api/admin/item-orders/:id/status', requireAdmin, async (req: Request, res: Response) => {
  const { status } = req.body ?? {};
  await db.query(`UPDATE item_orders SET status = $1 WHERE id = $2`, [
    String(status),
    Number(req.params.id),
  ]);
  await logAdmin(req.user!, 'UPDATE_ITEM_ORDER', `#${req.params.id}`, `Trạng thái -> ${status}`);
  res.json({ ok: true });
});

// News Management
app.post('/api/admin/news', requireAdmin, async (req: Request, res: Response) => {
  const { title, summary = '', body, thumbnail = '/art/news-security.svg' } = req.body ?? {};
  if (!title || !body) return res.status(400).json({ error: 'Vui lòng nhập tiêu đề và nội dung.' });
  const slug = `${slugify(title)}-${Date.now().toString().slice(-4)}`;
  const r = await db.queryOne<{ id: number }>(
    `INSERT INTO news (title, slug, summary, body, thumbnail) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [String(title).trim(), slug, String(summary).trim(), String(body), String(thumbnail)]
  );
  await logAdmin(req.user!, 'CREATE_NEWS', slug, `Đăng bài "${title}"`);
  res.status(201).json({ id: r!.id });
});

app.put('/api/admin/news/:id', requireAdmin, async (req: Request, res: Response) => {
  const { title, summary = '', body, thumbnail = '/art/news-security.svg' } = req.body ?? {};
  await db.query(`UPDATE news SET title = $1, summary = $2, body = $3, thumbnail = $4 WHERE id = $5`, [
    String(title).trim(),
    String(summary).trim(),
    String(body),
    String(thumbnail),
    Number(req.params.id),
  ]);
  await logAdmin(req.user!, 'UPDATE_NEWS', String(req.params.id), `Cập nhật bài "${title}"`);
  res.json({ ok: true });
});

app.delete('/api/admin/news/:id', requireAdmin, async (req: Request, res: Response) => {
  await db.query(`DELETE FROM news WHERE id = $1`, [Number(req.params.id)]);
  await logAdmin(req.user!, 'DELETE_NEWS', String(req.params.id), 'Xóa bài viết tin tức');
  res.json({ ok: true });
});

// Settings Management
app.get('/api/admin/settings', requireAdmin, async (_req: Request, res: Response) => {
  res.json({ settings: await getAllSettings() });
});

app.put('/api/admin/settings', requireAdmin, async (req: Request, res: Response) => {
  const entries = req.body?.settings as Record<string, string> | undefined;
  if (!entries) return res.status(400).json({ error: 'Dữ liệu cài đặt không hợp lệ.' });
  await db.withTransaction(async (tx) => {
    for (const [k, v] of Object.entries(entries)) {
      const val = typeof v === 'string' ? v : JSON.stringify(v);
      await tx.query(
        `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [k, val]
      );
    }
    await tx.query(
      `INSERT INTO admin_logs (admin_id, admin_username, action, target, detail) VALUES ($1, $2, 'UPDATE_SETTINGS', 'settings', 'Cập nhật cấu hình giao diện & shop')`,
      [req.user!.id, req.user!.username]
    );
  });
  res.json({ ok: true });
});

// Affiliate & Rewards Management
app.get('/api/admin/affiliate-and-rewards', requireAdmin, async (_req: Request, res: Response) => {
  const { rows: rewards } = await db.query(
    `SELECT r.*, u.username FROM reward_withdrawals r JOIN users u ON u.id = r.user_id ORDER BY r.id DESC`
  );
  const { rows: payouts } = await db.query(
    `SELECT ap.*, u.username FROM affiliate_payouts ap JOIN users u ON u.id = ap.user_id ORDER BY ap.id DESC`
  );
  const settings = await getAllSettings();
  res.json({ rewards, payouts, affiliateRate: settings.affiliate_rate_percent || '5' });
});

app.post('/api/admin/rewards/:id/decision', requireAdmin, async (req: Request, res: Response) => {
  const { decision, adminNote = '' } = req.body ?? {};
  await db.query(`UPDATE reward_withdrawals SET status = $1, admin_note = $2 WHERE id = $3`, [
    String(decision),
    String(adminNote),
    Number(req.params.id),
  ]);
  await logAdmin(req.user!, 'DECIDE_REWARD', `#${req.params.id}`, `Trạng thái -> ${decision}`);
  res.json({ ok: true });
});

app.post('/api/admin/affiliate-payouts/:id/decision', requireAdmin, async (req: Request, res: Response) => {
  const { decision } = req.body ?? {};
  const id = Number(req.params.id);
  try {
    const out = await db.withTransaction(async (tx) => {
      const payout = await tx.queryOne<{ id: number; user_id: number; amount: number; status: string }>(
        `SELECT * FROM affiliate_payouts WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (!payout || payout.status !== 'pending') {
        return { status: 400, body: { error: 'Yêu cầu không tồn tại hoặc đã xử lý.' } };
      }
      await tx.query(`UPDATE affiliate_payouts SET status = $1 WHERE id = $2`, [String(decision), id]);
      if (decision === 'rejected') {
        await tx.query(`UPDATE users SET commission_balance = commission_balance + $1 WHERE id = $2`, [
          payout.amount,
          payout.user_id,
        ]);
      } else if (decision === 'approved') {
        await tx.query(`UPDATE users SET balance = balance + $1 WHERE id = $2`, [payout.amount, payout.user_id]);
        const u = await tx.queryOne<{ balance: number }>(`SELECT balance FROM users WHERE id = $1`, [payout.user_id]);
        await tx.query(
          `INSERT INTO transactions (user_id, amount, note, balance_after) VALUES ($1, $2, $3, $4)`,
          [payout.user_id, payout.amount, `Chi trả hoa hồng tiếp thị #${id}`, u!.balance]
        );
      }
      await tx.query(
        `INSERT INTO admin_logs (admin_id, admin_username, action, target, detail) VALUES ($1, $2, 'DECIDE_AFFILIATE_PAYOUT', $3, $4)`,
        [req.user!.id, req.user!.username, `#${id}`, `${decision} ${payout.amount} ₫`]
      );
      return { status: 200, body: { ok: true } };
    });
    res.status(out.status).json(out.body);
  } catch {
    res.status(500).json({ error: 'Lỗi xử lý hoa hồng.' });
  }
});

app.get('/api/admin/logs', requireAdmin, async (_req: Request, res: Response) => {
  const { rows } = await db.query(`SELECT * FROM admin_logs ORDER BY id DESC LIMIT 100`);
  res.json({ logs: rows });
});

// Shared Cloud Image Upload helper (Cloudinary -> ImgBB)
async function uploadCloudImage(dataUrl: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const match = String(dataUrl).match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return { status: 400, body: { error: 'Định dạng ảnh không hợp lệ (chỉ hỗ trợ PNG, JPG, WEBP, GIF).' } };
  }
  const base64Data = match[2];
  const buf = Buffer.from(base64Data, 'base64');
  if (buf.length > 10 * 1024 * 1024) {
    return { status: 400, body: { error: 'Ảnh vượt quá giới hạn 10MB.' } };
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const cloudPreset = process.env.CLOUDINARY_UPLOAD_PRESET?.trim();
  const cloudKey = process.env.CLOUDINARY_API_KEY?.trim();
  const cloudSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const imgbbKey = process.env.IMGBB_API_KEY?.trim();

  if (cloudName && ((cloudKey && cloudSecret) || cloudPreset)) {
    const form = new FormData();
    form.append('file', String(dataUrl));
    form.append('folder', 'shopminh5');

    if (cloudKey && cloudSecret) {
      const timestamp = Math.floor(Date.now() / 1000);
      const toSign = `folder=shopminh5&timestamp=${timestamp}${cloudSecret}`;
      const signature = crypto.createHash('sha1').update(toSign).digest('hex');
      form.append('api_key', cloudKey);
      form.append('timestamp', String(timestamp));
      form.append('signature', signature);
    } else if (cloudPreset) {
      form.append('upload_preset', cloudPreset);
    }

    const upRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: form,
    });
    const upData = (await upRes.json()) as { secure_url?: string; error?: { message?: string } };
    if (!upRes.ok || !upData.secure_url) {
      return {
        status: 502,
        body: { error: `Cloudinary lỗi: ${upData.error?.message || upRes.statusText}` },
      };
    }
    return { status: 201, body: { url: upData.secure_url, provider: 'cloudinary' } };
  }

  if (imgbbKey) {
    const form = new FormData();
    form.append('image', base64Data);
    const upRes = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(imgbbKey)}`, {
      method: 'POST',
      body: form,
    });
    const upData = (await upRes.json()) as { data?: { url?: string }; error?: { message?: string } };
    if (!upRes.ok || !upData.data?.url) {
      return {
        status: 502,
        body: { error: `ImgBB lỗi: ${upData.error?.message || upRes.statusText}` },
      };
    }
    return { status: 201, body: { url: upData.data.url, provider: 'imgbb' } };
  }

  return {
    status: 503,
    body: { error: 'Chưa cấu hình Cloudinary hoặc ImgBB (CLOUDINARY_CLOUD_NAME / IMGBB_API_KEY) để lưu ảnh.' },
  };
}

// ---------------- COLLABORATOR (CTV) ROUTES ----------------

app.get('/api/ctv/overview', requireCtv, async (req: Request, res: Response) => {
  const uid = req.user!.id;
  const { rows: allowedProducts } = await db.query<{
    id: number;
    name: string;
    slug: string;
    account_type_default: string;
  }>(
    `SELECT id, name, slug, account_type_default
     FROM products
     WHERE active = 1 AND type = 'account_select' AND account_type_default IN ('reg', 'log')
     ORDER BY id ASC`
  );

  const stockAgg = await db.queryOne<{ available_count: string | number; sold_count: string | number }>(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'available') AS available_count,
       COUNT(*) FILTER (WHERE status = 'sold') AS sold_count
     FROM stock_items WHERE seller_id = $1`,
    [uid]
  );

  const salesAgg = await db.queryOne<{
    total_sale_revenue: string | number;
    total_payout: string | number;
    sold_orders: string | number;
  }>(
    `SELECT
       COUNT(*) AS sold_orders,
       COALESCE(SUM(price), 0) AS total_sale_revenue,
       COALESCE(SUM(seller_payout), 0) AS total_payout
     FROM orders WHERE seller_id = $1 AND status = 'completed'`,
    [uid]
  );

  const { rows: monthlyRaw } = await db.query<{
    month_key: string;
    month_label: string;
    sold_count: string | number;
    sale_revenue: string | number;
    seller_payout: string | number;
  }>(
    `SELECT
       TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month_key,
       TO_CHAR(DATE_TRUNC('month', created_at), 'MM/YYYY') AS month_label,
       COUNT(*) AS sold_count,
       COALESCE(SUM(price), 0) AS sale_revenue,
       COALESCE(SUM(seller_payout), 0) AS seller_payout
     FROM orders
     WHERE seller_id = $1 AND status = 'completed'
     GROUP BY DATE_TRUNC('month', created_at)
     ORDER BY DATE_TRUNC('month', created_at) DESC
     LIMIT 12`,
    [uid]
  );

  const monthlyMap = new Map<
    string,
    { monthKey: string; monthLabel: string; soldCount: number; saleRevenue: number; sellerPayout: number }
  >();
  const now = new Date();
  let curKey = '';
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    if (i === 0) curKey = k;
    monthlyMap.set(k, { monthKey: k, monthLabel: label, soldCount: 0, saleRevenue: 0, sellerPayout: 0 });
  }
  for (const r of monthlyRaw) {
    monthlyMap.set(r.month_key, {
      monthKey: r.month_key,
      monthLabel: r.month_label,
      soldCount: Number(r.sold_count || 0),
      saleRevenue: Number(r.sale_revenue || 0),
      sellerPayout: Number(r.seller_payout || 0),
    });
  }
  const monthlyStats = Array.from(monthlyMap.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  const curMonth = monthlyMap.get(curKey)!;

  res.json({
    allowedProducts,
    summary: {
      availableCount: Number(stockAgg?.available_count || 0),
      soldCount: Number(salesAgg?.sold_orders || stockAgg?.sold_count || 0),
      totalSaleRevenue: Number(salesAgg?.total_sale_revenue || 0),
      totalPayout: Number(salesAgg?.total_payout || 0),
      currentMonthSaleRevenue: curMonth.saleRevenue,
      currentMonthPayout: curMonth.sellerPayout,
    },
    monthlyStats,
  });
});

app.get('/api/ctv/stock/available-ids', requireCtv, async (req: Request, res: Response) => {
  const ids = await queryAvailableStockIds({
    sellerId: req.user!.id,
    accountType: String(req.query.accountType || ''),
    checkStatus: String(req.query.checkStatus || ''),
    q: String(req.query.q || ''),
  });
  res.json({ ids, total: ids.length });
});

app.get('/api/ctv/stock', requireCtv, async (req: Request, res: Response) => {
  const result = await queryPaginatedStock({
    sellerId: req.user!.id,
    status: String(req.query.status || ''),
    accountType: String(req.query.accountType || ''),
    checkStatus: String(req.query.checkStatus || ''),
    q: String(req.query.q || ''),
    page: Number(req.query.page || 1),
    limit: Number(req.query.limit || 30),
  });
  res.json(result);
});

async function validateCtvStockProduct(productId: number, accountType: string): Promise<string | null> {
  if (!['reg', 'log'].includes(accountType)) {
    return 'Cộng tác viên chỉ được đăng acc loại LOG hoặc REG (không được đăng Túi mù hay mục khác).';
  }
  const product = await db.queryOne<{ id: number; type: string; account_type_default: string; active: number }>(
    `SELECT id, type, account_type_default, active FROM products WHERE id = $1`,
    [productId]
  );
  if (!product || product.active !== 1) {
    return 'Danh mục sản phẩm không tồn tại hoặc đang ẩn.';
  }
  if (product.type !== 'account_select' || !['reg', 'log'].includes(product.account_type_default)) {
    return 'Cộng tác viên không được phép đăng vào Túi mù hoặc Dịch vụ/Vật phẩm.';
  }
  return null;
}

app.post('/api/ctv/stock/create', requireCtv, async (req: Request, res: Response) => {
  const {
    productId,
    credentials,
    previewImage = '/art/demo-acc.jpg',
    accountType = 'log',
    sellerPrice,
    note = '',
    rankInfo = 'Cao Thủ',
    skinsCount = 100,
    championsCount = 100,
  } = req.body ?? {};
  if (!credentials || !String(credentials).includes('|')) {
    return res.status(400).json({ error: 'Vui lòng nhập tài khoản theo định dạng: tài khoản|mật khẩu' });
  }
  const errMsg = await validateCtvStockProduct(Number(productId), String(accountType));
  if (errMsg) return res.status(400).json({ error: errMsg });

  const basePrice = Math.round(Number(sellerPrice));
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    return res.status(400).json({ error: 'Giá gốc nhận về phải lớn hơn 0.' });
  }
  const displayPrice = Math.round(basePrice * 1.1);
  const resolvedNote = String(note || '').trim() || DEFAULT_STOCK_NOTE;
  const itemCode = String(Math.floor(10000000 + Math.random() * 89999999));

  const r = await db.queryOne<{ id: number }>(
    `INSERT INTO stock_items (product_id, item_code, account_type, label, rank_info, skins_count, champions_count, price, seller_id, seller_price, data_enc, preview_image, note, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'available') RETURNING id`,
    [
      Number(productId),
      itemCode,
      String(accountType),
      `Tài khoản #${itemCode}`,
      String(rankInfo),
      Number(skinsCount) || 0,
      Number(championsCount) || 0,
      displayPrice,
      req.user!.id,
      basePrice,
      encryptSensitive(String(credentials).trim()),
      String(previewImage || '/art/demo-acc.jpg').trim(),
      resolvedNote,
    ]
  );
  res.status(201).json({ id: r!.id, itemCode, sellerPrice: basePrice, displayPrice });
});

app.post('/api/ctv/stock/bulk', requireCtv, async (req: Request, res: Response) => {
  const {
    productId,
    lines,
    accountType = 'log',
    sellerPrice,
    previewImage = '/art/demo-acc.jpg',
    note = '',
    rankInfo = 'Cao Thủ',
    skinsCount = 30,
    championsCount = 50,
  } = req.body ?? {};
  const errMsg = await validateCtvStockProduct(Number(productId), String(accountType));
  if (errMsg) return res.status(400).json({ error: errMsg });

  const basePrice = Math.round(Number(sellerPrice));
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    return res.status(400).json({ error: 'Giá gốc nhận về phải lớn hơn 0.' });
  }
  const displayPrice = Math.round(basePrice * 1.1);
  const resolvedNote = String(note || '').trim() || DEFAULT_STOCK_NOTE;
  const rawLines = String(lines || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.includes('|'));
  if (!rawLines.length) {
    return res.status(400).json({ error: 'Vui lòng nhập ít nhất 1 dòng tài khoản|mật khẩu hợp lệ.' });
  }

  let count = 0;
  await db.withTransaction(async (tx) => {
    for (const line of rawLines) {
      count += 1;
      const itemCode = String(Math.floor(10000000 + Math.random() * 89999999));
      await tx.query(
        `INSERT INTO stock_items (product_id, item_code, account_type, label, rank_info, skins_count, champions_count, price, seller_id, seller_price, data_enc, preview_image, note, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'available')`,
        [
          Number(productId),
          itemCode,
          String(accountType),
          `Tài khoản #${itemCode}`,
          String(rankInfo),
          Number(skinsCount) || 0,
          Number(championsCount) || 0,
          displayPrice,
          req.user!.id,
          basePrice,
          encryptSensitive(line),
          String(previewImage || '/art/demo-acc.jpg'),
          resolvedNote,
        ]
      );
    }
  });
  res.status(201).json({ ok: true, count, sellerPrice: basePrice, displayPrice });
});

app.put('/api/ctv/stock/:id', requireCtv, async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const { credentials, previewImage, accountType, sellerPrice, note } = req.body ?? {};
  if (!['reg', 'log'].includes(String(accountType))) {
    return res.status(400).json({ error: 'Cộng tác viên chỉ được dùng loại REG hoặc LOG.' });
  }
  const existing = await db.queryOne<{ status: string; data_enc: string; seller_id: number | null }>(
    `SELECT status, data_enc, seller_id FROM stock_items WHERE id = $1`,
    [id]
  );
  if (!existing || existing.seller_id !== req.user!.id) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản thuộc kho của bạn.' });
  }
  if (existing.status === 'sold') {
    return res.status(400).json({ error: 'Không thể sửa tài khoản đã bán.' });
  }
  const basePrice = Math.round(Number(sellerPrice));
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    return res.status(400).json({ error: 'Giá gốc phải lớn hơn 0.' });
  }
  const displayPrice = Math.round(basePrice * 1.1);
  const cleanCreds = String(credentials).trim();
  const credsChanged = decryptSensitive(existing.data_enc) !== cleanCreds;

  await db.query(
    credsChanged
      ? `UPDATE stock_items SET data_enc = $1, preview_image = $2, account_type = $3, price = $4, seller_price = $5, note = $6, check_status = '', check_message = '', checked_at = NULL WHERE id = $7`
      : `UPDATE stock_items SET data_enc = $1, preview_image = $2, account_type = $3, price = $4, seller_price = $5, note = $6 WHERE id = $7`,
    [
      encryptSensitive(cleanCreds),
      String(previewImage || '/art/demo-acc.jpg'),
      String(accountType),
      displayPrice,
      basePrice,
      String(note || ''),
      id,
    ]
  );
  res.json({ ok: true, sellerPrice: basePrice, displayPrice });
});

app.delete('/api/ctv/stock/:id', requireCtv, async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const row = await db.queryOne<{ status: string; seller_id: number | null }>(
    `SELECT status, seller_id FROM stock_items WHERE id = $1`,
    [id]
  );
  if (!row || row.seller_id !== req.user!.id) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản thuộc kho của bạn.' });
  }
  if (row.status === 'sold') {
    return res.status(400).json({ error: 'Không thể xóa tài khoản đã bán.' });
  }
  await db.query(`DELETE FROM stock_items WHERE id = $1`, [id]);
  res.json({ ok: true });
});

app.post('/api/ctv/stock/check-batch', requireCtv, async (req: Request, res: Response) => {
  const batchRate = checkRateLimit(`fastcheck-batch-user:${req.user!.id}`, 15, 60 * 1000);
  if (!batchRate.allowed) {
    return res.status(429).json({
      error: `Bạn chạy check hàng loạt quá nhanh. Vui lòng đợi ${batchRate.retryAfterSec} giây.`,
    });
  }
  const { ids, limit = 10, delayMs = 2000 } = req.body ?? {};
  const maxBatch = Math.min(Math.max(Number(limit) || 10, 1), 20);
  const waitMs = Math.min(Math.max(Number(delayMs) || 2000, 500), 10000);

  let rows: Array<{ id: number; item_code: string; data_enc: string }>;
  if (Array.isArray(ids) && ids.length > 0) {
    const cleanIds = ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 20);
    if (!cleanIds.length) return res.status(400).json({ error: 'Danh sách ID không hợp lệ.' });
    const resRows = await db.query<{ id: number; item_code: string; data_enc: string }>(
      `SELECT id, item_code, data_enc FROM stock_items
       WHERE seller_id = $1 AND status = 'available' AND id = ANY($2::int[])
       ORDER BY id DESC`,
      [req.user!.id, cleanIds]
    );
    rows = resRows.rows;
  } else {
    const resRows = await db.query<{ id: number; item_code: string; data_enc: string }>(
      `SELECT id, item_code, data_enc FROM stock_items
       WHERE seller_id = $1 AND status = 'available'
       ORDER BY id DESC LIMIT $2`,
      [req.user!.id, maxBatch]
    );
    rows = resRows.rows;
  }

  if (!rows.length) {
    return res.status(400).json({ error: 'Không có tài khoản khả dụng nào thuộc kho của bạn để check.' });
  }

  const batchOut = await runBatchFastCheck(rows, waitMs);
  res.json({ ok: true, ...batchOut });
});

app.post('/api/ctv/stock/:id/check', requireCtv, async (req: Request, res: Response) => {
  const checkRate = checkRateLimit(`fastcheck-user:${req.user!.id}`, 20, 60 * 1000);
  if (!checkRate.allowed) {
    return res.status(429).json({
      error: `Bạn check nhanh quá liên tục. Vui lòng đợi ${checkRate.retryAfterSec} giây.`,
    });
  }
  const id = Number(req.params.id);
  const row = await db.queryOne<{ id: number; item_code: string; data_enc: string; status: string; seller_id: number | null }>(
    `SELECT id, item_code, data_enc, status, seller_id FROM stock_items WHERE id = $1`,
    [id]
  );
  if (!row || row.seller_id !== req.user!.id) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản thuộc kho của bạn.' });
  }
  if (row.status === 'sold') {
    return res.status(400).json({ error: 'Không thể check tài khoản đã bán.' });
  }

  const credentials = decryptSensitive(row.data_enc);
  const { checkGarenaAccountFast } = await import('./fastChecker.ts');
  const result = await enqueueFastCheckTask(() => checkGarenaAccountFast(credentials, 12000), 1200);

  await db.query(
    `UPDATE stock_items SET check_status = $1, check_message = $2, checked_at = NOW() WHERE id = $3`,
    [result.status, result.message, row.id]
  );

  res.json({
    ok: true,
    id: row.id,
    itemCode: row.item_code,
    check_status: result.status,
    check_message: result.message,
    checked_at: new Date().toISOString(),
    result,
  });
});

app.get('/api/ctv/sales', requireCtv, async (req: Request, res: Response) => {
  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT o.id, o.order_code, o.price AS sale_price, o.seller_payout,
            (o.price - o.seller_payout) AS shop_fee, o.created_at,
            u.username AS buyer_username,
            p.name AS product_name,
            s.item_code, s.account_type, s.data_enc
     FROM orders o
     JOIN users u ON u.id = o.user_id
     JOIN products p ON p.id = o.product_id
     LEFT JOIN stock_items s ON s.id = o.stock_item_id
     WHERE o.seller_id = $1 AND o.status = 'completed'
     ORDER BY o.id DESC LIMIT 200`,
    [req.user!.id]
  );
  res.json({
    sales: rows.map((r) => ({
      ...r,
      data_plain: r.data_enc ? decryptSensitive(String(r.data_enc)) : '',
      data_enc: undefined,
    })),
  });
});

app.post('/api/ctv/upload', requireCtv, async (req: Request, res: Response) => {
  try {
    const out = await uploadCloudImage(String(req.body?.dataUrl || ''));
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('CTV upload error:', err);
    return res.status(500).json({ error: 'Lỗi tải ảnh lên cloud.' });
  }
});

// Admin Image Upload -> Cloudinary (if configured) -> ImgBB (if configured)
app.post('/api/admin/upload', requireAdmin, async (req: Request, res: Response) => {
  try {
    const out = await uploadCloudImage(String(req.body?.dataUrl || ''));
    if (out.status === 201 && out.body.url) {
      await logAdmin(
        req.user!,
        'UPLOAD_IMAGE_CLOUD',
        String(out.body.url),
        String(out.body.provider || 'cloud')
      );
    }
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ error: 'Lỗi tải ảnh lên cloud.' });
  }
});

// ---------------- INSTALLMENT ACCOUNT MANAGEMENT (Admin & CTV) ----------------

function registerInstallmentRoutes(
  prefix: string,
  authGuard: (req: Request, res: Response, next: NextFunction) => void,
  scopeToOwner: boolean
) {
  app.get(prefix, authGuard, async (req: Request, res: Response) => {
    const ownerId = scopeToOwner
      ? req.user!.id
      : Number(req.query.ownerId) > 0
      ? Number(req.query.ownerId)
      : undefined;
    const result = await queryPaginatedInstallments({
      ownerId,
      status: String(req.query.status || ''),
      checkStatus: String(req.query.checkStatus || ''),
      q: String(req.query.q || ''),
      page: Number(req.query.page || 1),
      limit: Number(req.query.limit || 20),
    });
    res.json(result);
  });

  app.get(`${prefix}/available-ids`, authGuard, async (req: Request, res: Response) => {
    const ownerId = scopeToOwner ? req.user!.id : undefined;
    const ids = await queryInstallmentCheckIds({
      ownerId,
      status: String(req.query.status || ''),
      checkStatus: String(req.query.checkStatus || ''),
      q: String(req.query.q || ''),
    });
    res.json({ ids, total: ids.length });
  });

  app.post(prefix, authGuard, async (req: Request, res: Response) => {
    const {
      credentials,
      originalPrice,
      paidAmount,
      paidPercent,
      buyerName,
      buyerContact,
      dueDate,
      reminderCycle,
      note,
      status,
    } = req.body ?? {};
    const out = await createInstallmentRecord({
      ownerId: req.user!.id,
      credentials: String(credentials || ''),
      originalPrice: Number(originalPrice),
      paidAmount: paidAmount !== undefined && paidAmount !== '' ? Number(paidAmount) : undefined,
      paidPercent: paidPercent !== undefined && paidPercent !== '' ? Number(paidPercent) : undefined,
      buyerName: String(buyerName || ''),
      buyerContact: String(buyerContact || ''),
      dueDate: String(dueDate || ''),
      reminderCycle: reminderCycle ? String(reminderCycle) : undefined,
      note: String(note || ''),
      status: status ? String(status) : undefined,
    });
    if (out.error) return res.status(400).json({ error: out.error });
    if (!scopeToOwner) {
      await logAdmin(req.user!, 'CREATE_INSTALLMENT', `#${out.id}`, `Thêm acc góp: ${String(buyerName || '')}`);
    }
    res.status(201).json({ ok: true, id: out.id });
  });

  app.put(`${prefix}/:id`, authGuard, async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const {
      credentials,
      originalPrice,
      paidAmount,
      paidPercent,
      buyerName,
      buyerContact,
      dueDate,
      reminderCycle,
      note,
      status,
    } = req.body ?? {};
    const out = await updateInstallmentRecord({
      id,
      ownerIdLimit: scopeToOwner ? req.user!.id : undefined,
      credentials: String(credentials || ''),
      originalPrice: Number(originalPrice),
      paidAmount: paidAmount !== undefined && paidAmount !== '' ? Number(paidAmount) : undefined,
      paidPercent: paidPercent !== undefined && paidPercent !== '' ? Number(paidPercent) : undefined,
      buyerName: String(buyerName || ''),
      buyerContact: String(buyerContact || ''),
      dueDate: String(dueDate || ''),
      reminderCycle: reminderCycle ? String(reminderCycle) : undefined,
      note: String(note || ''),
      status: status ? String(status) : undefined,
    });
    if (!out.ok) return res.status(400).json({ error: out.error });
    if (!scopeToOwner) {
      await logAdmin(req.user!, 'UPDATE_INSTALLMENT', `#${id}`, `Cập nhật acc góp (${String(buyerName || '')})`);
    }
    res.json({ ok: true });
  });

  app.patch(`${prefix}/:id/complete`, authGuard, async (req: Request, res: Response) => {
    await ensureInstallmentsTable();
    const id = Number(req.params.id);
    const row = await db.queryOne<{ id: number; owner_id: number; original_price: number }>(
      `SELECT id, owner_id, original_price FROM installment_accounts WHERE id = $1`,
      [id]
    );
    if (!row) return res.status(404).json({ error: 'Không tìm thấy acc góp.' });
    if (scopeToOwner && row.owner_id !== req.user!.id) {
      return res.status(403).json({ error: 'Bạn không có quyền thao tác acc góp này.' });
    }
    await db.query(
      `UPDATE installment_accounts
       SET paid_amount = original_price, paid_percent = 100, status = 'completed', updated_at = NOW()
       WHERE id = $1`,
      [id]
    );
    if (!scopeToOwner) {
      await logAdmin(req.user!, 'COMPLETE_INSTALLMENT', `#${id}`, 'Đánh dấu đã góp đủ 100%');
    }
    res.json({ ok: true });
  });

  app.delete(`${prefix}/:id`, authGuard, async (req: Request, res: Response) => {
    await ensureInstallmentsTable();
    const id = Number(req.params.id);
    const row = await db.queryOne<{ id: number; owner_id: number }>(
      `SELECT id, owner_id FROM installment_accounts WHERE id = $1`,
      [id]
    );
    if (!row) return res.status(404).json({ error: 'Không tìm thấy acc góp.' });
    if (scopeToOwner && row.owner_id !== req.user!.id) {
      return res.status(403).json({ error: 'Bạn không có quyền xóa acc góp này.' });
    }
    await db.query(`DELETE FROM installment_accounts WHERE id = $1`, [id]);
    if (!scopeToOwner) {
      await logAdmin(req.user!, 'DELETE_INSTALLMENT', `#${id}`, 'Xóa acc trả góp');
    }
    res.json({ ok: true });
  });

  app.post(`${prefix}/check-batch`, authGuard, async (req: Request, res: Response) => {
    const batchRate = checkRateLimit(`fastcheck-batch-user:${req.user!.id}`, 15, 60 * 1000);
    if (!batchRate.allowed) {
      return res.status(429).json({
        error: `Bạn chạy check hàng loạt quá nhanh. Vui lòng đợi ${batchRate.retryAfterSec} giây.`,
      });
    }
    const { ids, delayMs = 2000 } = req.body ?? {};
    const waitMs = Math.min(Math.max(Number(delayMs) || 2000, 500), 10000);
    const out = await runInstallmentBatchCheck(
      Array.isArray(ids) ? ids : [],
      waitMs,
      scopeToOwner ? req.user!.id : undefined,
      enqueueFastCheckTask
    );
    res.status(out.status).json(out.body);
  });

  app.post(`${prefix}/:id/check`, authGuard, async (req: Request, res: Response) => {
    const checkRate = checkRateLimit(`fastcheck-user:${req.user!.id}`, 20, 60 * 1000);
    if (!checkRate.allowed) {
      return res.status(429).json({
        error: `Bạn check nhanh quá liên tục. Vui lòng đợi ${checkRate.retryAfterSec} giây.`,
      });
    }
    const out = await runInstallmentSingleCheck(
      Number(req.params.id),
      scopeToOwner ? req.user!.id : undefined,
      enqueueFastCheckTask
    );
    res.status(out.status).json(out.body);
  });

  app.post(`${prefix}/send-reminders`, authGuard, async (req: Request, res: Response) => {
    const result = await checkAndSendInstallmentReminders({
      ownerId: scopeToOwner ? req.user!.id : undefined,
    });
    res.json({ ok: true, ...result });
  });
}

registerInstallmentRoutes('/api/admin/installments', requireAdmin, true);
registerInstallmentRoutes('/api/ctv/installments', requireCtv, true);

app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const anyErr = err as { type?: string; status?: number; message?: string };
  if (anyErr?.type === 'entity.too.large' || anyErr?.status === 413) {
    return res.status(413).json({ error: 'Ảnh hoặc dữ liệu gửi lên vượt quá dung lượng cho phép (tối đa 10MB).' });
  }
  if (anyErr?.status && anyErr.status >= 400 && anyErr.status < 500) {
    return res.status(anyErr.status).json({ error: anyErr.message || 'Yêu cầu không hợp lệ.' });
  }
  console.error('Unhandled API error:', err);
  return res.status(500).json({ error: anyErr?.message || 'Lỗi máy chủ nội bộ.' });
});

export { app };
export default app;
