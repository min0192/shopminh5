import path from 'node:path';
import fs from 'node:fs';
import express, { type NextFunction, type Request, type Response } from 'express';
import { app } from './index.ts';
import { checkAndSendInstallmentReminders } from './installments.ts';
import { seedIfEmpty } from './seed.ts';

// Load local .env if present (skipped cleanly on Render where env vars are injected)
const ENV_FILE = path.resolve(process.cwd(), '.env');
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const PORT = Number(process.env.PORT || 3000);
const candidateDistDirs = [
  path.resolve(process.cwd(), 'dist'),
  path.resolve(process.cwd(), '.cloudflare', 'output', 'v1', 'workers', 'default', 'assets'),
];
const DIST_DIR = candidateDistDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (DIST_DIR) {
  app.use(express.static(DIST_DIR, { dotfiles: 'allow' }));
  app.get('/{*splat}', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) return next();
    if ((req.path === '/admin' || req.path.startsWith('/admin/')) && req.user?.role !== 'admin') {
      return res.redirect(302, '/home');
    }
    if ((req.path === '/ctv' || req.path.startsWith('/ctv/')) && req.user?.role !== 'ctv') {
      return res.redirect(302, '/home');
    }
    res.sendFile('index.html', { root: DIST_DIR, dotfiles: 'allow' });
  });
}

seedIfEmpty()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server listening on http://localhost:${PORT}`);
    });
    // Kiểm tra và gửi email nhắc hạn góp (trước 1 ngày & đúng ngày hạn) sau khi khởi động và định kỳ mỗi 15 phút
    setTimeout(() => {
      checkAndSendInstallmentReminders().catch((err) =>
        console.error('Installment reminder sweep error:', err)
      );
    }, 10_000);
    setInterval(() => {
      checkAndSendInstallmentReminders().catch((err) =>
        console.error('Installment reminder sweep error:', err)
      );
    }, 15 * 60 * 1000);
  })
  .catch((err) => {
    console.error('Failed to initialize PostgreSQL database:', err);
    process.exit(1);
  });
