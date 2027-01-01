import crypto from 'node:crypto';

export function generateRandomPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%';
  const all = upper + lower + digits + symbols;

  const pick = (charset: string) => charset[crypto.randomInt(0, charset.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function isEmailConfigured(): boolean {
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSmtp = Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
  return hasResend || hasSmtp;
}

export async function sendEmail(params: {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
  shopName?: string;
}): Promise<void> {
  const shop = params.shopName || 'SHOPMINH5';
  const recipients = (Array.isArray(params.to) ? params.to : [params.to])
    .map((e) => String(e || '').trim())
    .filter(Boolean);
  if (!recipients.length) {
    throw new Error('No recipient email provided.');
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const from = process.env.MAIL_FROM?.trim() || `${shop} <onboarding@resend.dev>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Resend API error (${res.status}): ${errText}`);
    }
    return;
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpUser && smtpPass) {
    const nodemailer = await import('nodemailer');
    const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT || 465);
    const transporter = nodemailer.default.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });
    await transporter.sendMail({
      from: process.env.MAIL_FROM?.trim() || `${shop} <${smtpUser}>`,
      to: recipients.join(', '),
      subject: params.subject,
      text: textOrEmpty(params.text),
      html: params.html,
    });
    return;
  }

  throw new Error('Email service is not configured.');
}

function textOrEmpty(s: string): string {
  return s || '';
}

export async function sendPasswordResetEmail(params: {
  to: string;
  username: string;
  newPassword: string;
  shopName?: string;
}): Promise<void> {
  const shop = params.shopName || 'SHOPMINH5';
  const subject = `[${shop}] Khôi phục mật khẩu tài khoản ${params.username}`;
  const textBody = [
    `Xin chào ${params.username},`,
    ``,
    `Hệ thống ${shop} đã nhận được yêu cầu cấp lại mật khẩu cho tài khoản của bạn.`,
    `Mật khẩu mới ngẫu nhiên của bạn là: ${params.newPassword}`,
    ``,
    `Vui lòng đăng nhập tại https://shopminh5.com và vào mục Hồ sơ để đổi lại mật khẩu theo ý muốn.`,
    `Nếu bạn không thực hiện yêu cầu này, vui lòng liên hệ hỗ trợ ngay.`,
  ].join('\n');

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
      <h2 style="margin: 0 0 12px; color: #0944f6;">${shop} — Khôi phục mật khẩu</h2>
      <p>Xin chào <strong>${params.username}</strong>,</p>
      <p>Hệ thống đã tạo một mật khẩu ngẫu nhiên mới cho tài khoản của bạn:</p>
      <div style="margin: 16px 0; padding: 14px 18px; background: #f1f5f9; border-radius: 8px; font-size: 18px; font-weight: bold; letter-spacing: 1px; text-align: center; color: #0944f6;">
        ${params.newPassword}
      </div>
      <p style="font-size: 13px; color: #475569;">
        Vui lòng đăng nhập bằng mật khẩu mới này và vào mục <strong>Hồ sơ</strong> để đổi lại mật khẩu riêng của bạn.
      </p>
    </div>
  `;

  await sendEmail({ to: params.to, subject, text: textBody, html: htmlBody, shopName: shop });
}

export async function sendInstallmentReminderEmail(params: {
  to: string | string[];
  accountUsername: string;
  remainingAmount: number;
  paidAmount: number;
  paidPercent: number;
  originalPrice: number;
  buyerName: string;
  buyerContact?: string;
  dueDate: string;
  reminderCycle?: 'once' | 'weekly' | 'monthly';
  kind: 'before_1d' | 'due_today';
  note?: string;
  ownerUsername?: string;
  shopName?: string;
}): Promise<void> {
  const shop = params.shopName || 'SHOPMINH5';
  const fmtVnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`;
  const [y, m, d] = params.dueDate.split('-');
  const dueDisplay = y && m && d ? `${d}/${m}/${y}` : params.dueDate;
  const cycleLabel =
    params.reminderCycle === 'weekly'
      ? 'Hàng tuần'
      : params.reminderCycle === 'monthly'
      ? 'Hàng tháng'
      : 'Theo ngày hạn';
  const isToday = params.kind === 'due_today';
  const timingLabel = isToday
    ? `ĐẾN HẠN GÓP HÔM NAY (${dueDisplay})`
    : `SẮP ĐẾN HẠN GÓP TRƯỚC 1 NGÀY (Hạn ${dueDisplay})`;
  const subject = `[${shop}] ${timingLabel} — Tài khoản ${params.accountUsername}`;

  const textBody = [
    `Tài khoản ${params.accountUsername} này ${isToday ? 'đến hạn góp hôm nay' : 'sắp đến hạn góp (còn 1 ngày)'}, số tiền góp: ${fmtVnd(params.remainingAmount)}.`,
    ``,
    `Chi tiết acc trả góp:`,
    `- Tài khoản acc: ${params.accountUsername}`,
    `- Giá gốc: ${fmtVnd(params.originalPrice)}`,
    `- Đã góp: ${fmtVnd(params.paidAmount)} (${params.paidPercent}%)`,
    `- Số tiền cần góp (còn lại): ${fmtVnd(params.remainingAmount)}`,
    `- Hạn góp: ${dueDisplay} (${cycleLabel})`,
    `- Người mua: ${params.buyerName || 'Chưa rõ'}${params.buyerContact ? ` (${params.buyerContact})` : ''}`,
    params.ownerUsername ? `- Người quản lý: ${params.ownerUsername}` : '',
    params.note ? `- Ghi chú: ${params.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
      <h2 style="margin: 0 0 12px; color: ${isToday ? '#dc2626' : '#d97706'};">
        ${shop} — ${timingLabel}
      </h2>
      <p style="font-size: 15px; line-height: 1.5;">
        Tài khoản <strong>${params.accountUsername}</strong> này ${
    isToday ? 'đến hạn góp hôm nay' : 'sắp đến hạn góp (trước 1 ngày)'
  }, số tiền góp: <strong style="color: #dc2626;">${fmtVnd(params.remainingAmount)}</strong>.
      </p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px;">
        <tr><td style="padding: 6px 0; color: #64748b;">Tài khoản acc:</td><td style="padding: 6px 0; font-weight: bold;">${params.accountUsername}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Giá gốc acc:</td><td style="padding: 6px 0; font-weight: bold;">${fmtVnd(params.originalPrice)}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Đã góp:</td><td style="padding: 6px 0; font-weight: bold; color: #059669;">${fmtVnd(params.paidAmount)} (${params.paidPercent}%)</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Số tiền cần góp:</td><td style="padding: 6px 0; font-weight: bold; color: #dc2626;">${fmtVnd(params.remainingAmount)}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Hạn góp:</td><td style="padding: 6px 0; font-weight: bold;">${dueDisplay} (${cycleLabel})</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Người mua:</td><td style="padding: 6px 0; font-weight: bold;">${params.buyerName || '—'}${params.buyerContact ? ` (${params.buyerContact})` : ''}</td></tr>
        ${params.ownerUsername ? `<tr><td style="padding: 6px 0; color: #64748b;">Người quản lý:</td><td style="padding: 6px 0;">${params.ownerUsername}</td></tr>` : ''}
        ${params.note ? `<tr><td style="padding: 6px 0; color: #64748b;">Ghi chú:</td><td style="padding: 6px 0;">${params.note}</td></tr>` : ''}
      </table>
      <p style="font-size: 12px; color: #64748b;">Quản lý chi tiết tại <a href="https://shopminh5.com">shopminh5.com</a>.</p>
    </div>
  `;

  await sendEmail({ to: params.to, subject, text: textBody, html: htmlBody, shopName: shop });
}
