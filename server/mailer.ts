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
        to: [params.to],
        subject,
        text: textBody,
        html: htmlBody,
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
      to: params.to,
      subject,
      text: textBody,
      html: htmlBody,
    });
    return;
  }

  throw new Error('Email service is not configured.');
}
