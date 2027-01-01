import { db } from './db.ts';

async function upsertSetting(key: string, value: string): Promise<void> {
  await db.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`,
    [key, value]
  );
}

export async function seedIfEmpty(): Promise<void> {
  await db.init();
  await db.query(`ALTER TABLE stock_items ADD COLUMN IF NOT EXISTS check_status TEXT NOT NULL DEFAULT ''`);
  await db.query(`ALTER TABLE stock_items ADD COLUMN IF NOT EXISTS check_message TEXT NOT NULL DEFAULT ''`);
  await db.query(`ALTER TABLE stock_items ADD COLUMN IF NOT EXISTS checked_at TIMESTAMPTZ`);
  await db.query(`ALTER TABLE stock_items ADD COLUMN IF NOT EXISTS seller_id INTEGER REFERENCES users(id) ON DELETE SET NULL`);
  await db.query(`ALTER TABLE stock_items ADD COLUMN IF NOT EXISTS seller_price INTEGER NOT NULL DEFAULT 0`);
  await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS seller_id INTEGER REFERENCES users(id) ON DELETE SET NULL`);
  await db.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS seller_payout INTEGER NOT NULL DEFAULT 0`);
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
  await db.query(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_role_check') THEN
        ALTER TABLE users DROP CONSTRAINT users_role_check;
      END IF;
      ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('member', 'ctv', 'admin'));
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  const countRow = await db.queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM groups`);
  if (Number(countRow?.c || 0) > 0) return;

  const defaultSettings: Record<string, string> = {
    shop_name: 'SHOPMINH5',
    shop_tagline: 'CHÀO MỪNG BẠN ĐẾN VỚI SHOPMINH5 - SHOP BÁN TÀI KHOẢN GAME & TÚI MÙ TỰ ĐỘNG UY TÍN',
    logo_text: 'SHOPMINH5',
    banner_image: '/art/shopminh5-hero.jpg',
    log_tier_image_duoi_1tr: '/art/log-duoi-1tr.jpg',
    log_tier_image_1tr_3tr: '/art/log-1tr-3tr.jpg',
    log_tier_image_3tr_5tr: '/art/log-3tr-5tr.jpg',
    log_tier_image_tren_5tr: '/art/log-tren-5tr.jpg',
    primary_color: '#0944f6',
    secondary_color: '#8b5cf6',
    banner_slides: JSON.stringify([
      {
        title: 'SHOPMINH5 — TÌM ACC THEO YÊU CẦU',
        subtitle: 'REG • LOG • TÚI MÙ • THU ACC LIÊN QUÂN VIP GIÁ CAO',
        badge: 'GIÁ RẺ NHẤT THỊ TRƯỜNG',
        cta: 'KHÁM PHÁ NGAY',
        theme: 'blue',
      },
      {
        title: 'HỖ TRỢ TRẢ GÓP QUA ZALO 0855809219',
        subtitle: 'GÓP 50% NHẬN ACC CHƠI TRƯỚC • ĐỔI ĐƯỢC MẬT KHẨU & SĐT',
        badge: 'UY TÍN HÀNG ĐẦU',
        cta: 'NẠP TIỀN NGAY',
        theme: 'violet',
      },
      {
        title: 'NẠP NGÂN HÀNG VIETQR TỰ ĐỘNG',
        subtitle: 'CỘNG SỐ DƯ NHANH CHÓNG • HỆ THỐNG POSTGRESQL AN TOÀN',
        badge: 'HỖ TRỢ 24/7',
        cta: 'NẠP TIỀN NGAY',
        theme: 'emerald',
      },
    ]),
    notice_lines: JSON.stringify([
      { prefix: 'Shop chỉ dùng 1 Zalo / Hotline hỗ trợ duy nhất', highlight: '0855809219', suffix: 'quý khách kiểm tra kỹ trước khi giao dịch' },
      { prefix: 'Facebook chính thức:', highlight: 'Đoàn Tuấn Minh (tuanminh02.gdtg)', suffix: '' },
      { prefix: 'Lưu ý: Tiền nạp vào shop chỉ dùng để mua hàng trên hệ thống, hỗ trợ trả góp liên hệ trực tiếp Zalo 0855809219.', highlight: '', suffix: '' },
    ]),
    popup_title: 'THÔNG BÁO HỆ THỐNG',
    popup_content:
      'Chào mừng bạn đến với SHOPMINH5! Mọi tài khoản đều hiển thị giá minh bạch và ảnh chi tiết trước khi mua. Đủ số dư hệ thống giao ngay tài khoản|mật khẩu; nếu thiếu số dư bạn có thể bấm "Liên hệ trả góp" qua Zalo 0855809219.',
    marquee_announce:
      'CHÀO MỪNG BẠN ĐẾN VỚI SHOPMINH5 - SHOP BÁN TÀI KHOẢN GAME (REG / LOG / TÚI MÙ) TỰ ĐỘNG 24/7 • HOTLINE / ZALO: 0855809219!',
    support_greeting:
      'CHÚNG TÔI Ở ĐÂY! SHOPMINH5 luôn đặt uy tín và trải nghiệm khách hàng lên hàng đầu, sẵn sàng hỗ trợ trả góp & bảo hành nhanh chóng.',
    support_hours: 'Sáng: 8h00 -> 11h30 | Chiều: 13h00 -> 22h00',
    zalo_number: '0855809219',
    zalo_link: 'https://zalo.me/0855809219',
    facebook_link: 'https://www.facebook.com/tuanminh02.gdtg',
    community_link: 'https://zalo.me/g/jvtrmm973',
    change_pass_guide_link: 'https://account.garena.com/',
    collage_link: 'https://shoptmin.com/',
    installment_notify_email: 'minh11992200@gmail.com',
    bank_name: 'Ngân hàng TMCP Quân đội (MB Bank)',
    bank_bin: '970422',
    bank_account_no: '780192',
    bank_account_name: 'DOAN TUAN MINH',
    bank_webhook_token: '',
    min_deposit_vnd: '10000',
    affiliate_rate_percent: '5',
    footer_copyright: '© 2026 shopminh5. Tất cả quyền được bảo lưu.',
    footer_credit: 'Phát triển bởi SHOPMINH5 • v3.1.0 (PostgreSQL)',
  };

  for (const [k, v] of Object.entries(defaultSettings)) {
    await upsertSetting(k, v);
  }

  const g1 = (await db.queryOne<{ id: number }>(`INSERT INTO groups (name, has_search, sort) VALUES ($1, $2, $3) RETURNING id`, [
    'Acc Liên Quân LOG',
    1,
    1,
  ]))!.id;
  const g2 = (await db.queryOne<{ id: number }>(`INSERT INTO groups (name, has_search, sort) VALUES ($1, $2, $3) RETURNING id`, [
    'Kho acc reg',
    1,
    2,
  ]))!.id;
  const g3 = (await db.queryOne<{ id: number }>(`INSERT INTO groups (name, has_search, sort) VALUES ($1, $2, $3) RETURNING id`, [
    'Túi Mù Thử Vận May (Skin SS / SSS)',
    0,
    3,
  ]))!.id;
  const g4 = (await db.queryOne<{ id: number }>(`INSERT INTO groups (name, has_search, sort) VALUES ($1, $2, $3) RETURNING id`, [
    'Dịch Vụ Cày Thuê & Vật Phẩm',
    0,
    4,
  ]))!.id;

  const insertProduct = async (p: {
    groupId: number;
    name: string;
    slug: string;
    price: number;
    origPrice: number;
    image: string;
    type: string;
    accType: 'reg' | 'log' | 'tui_mu';
    catTag: string;
    badge: string;
    canChange: number;
    desc: string;
    sold: number;
    sort: number;
    active?: number;
  }): Promise<number> => {
    const r = await db.queryOne<{ id: number }>(
      `INSERT INTO products (group_id, name, slug, price, original_price, image, type, account_type_default, category_tag, badge_text, can_change_password, description, sold_count, active, sort)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
      [
        p.groupId,
        p.name,
        p.slug,
        p.price,
        p.origPrice,
        p.image,
        p.type,
        p.accType,
        p.catTag,
        p.badge,
        p.canChange,
        p.desc,
        p.sold,
        p.active ?? 1,
        p.sort,
      ]
    );
    return r!.id;
  };

  await insertProduct({
    groupId: g1,
    name: 'acc liên quân log',
    slug: 'acc-lien-quan-log',
    price: 2000000,
    origPrice: 3000000,
    image: '/art/demo-acc.jpg',
    type: 'account_select',
    accType: 'log',
    catTag: 'type2',
    badge: 'TỰ CHIA THEO MỨC GIÁ',
    canChange: 1,
    desc: 'Admin chỉ cần thêm tài khoản vào mục "acc liên quân log", hệ thống tự động phân chia theo 4 mức giá: Dưới 1tr, 1tr đến 3tr, 3tr đến 5tr, Trên 5tr.',
    sold: 0,
    sort: 1,
  });

  await insertProduct({
    groupId: g2,
    name: 'Acc reg skin bậc SS',
    slug: 'acc-reg-skin-bac-ss',
    price: 69000,
    origPrice: 120000,
    image: '/art/demo-acc.jpg',
    type: 'account_select',
    accType: 'reg',
    catTag: 'type1',
    badge: 'LOẠI REG • SKIN SS',
    canChange: 1,
    desc: 'Tài khoản REG trắng thông tin sở hữu trang phục bậc SS đẹp mắt, đổi được mật khẩu & SĐT.',
    sold: 0,
    sort: 1,
  });

  await insertProduct({
    groupId: g2,
    name: 'Acc reg skin bậc SSS',
    slug: 'acc-reg-skin-bac-sss',
    price: 149000,
    origPrice: 250000,
    image: '/art/demo-acc.jpg',
    type: 'account_select',
    accType: 'reg',
    catTag: 'type1',
    badge: 'LOẠI REG • SKIN SSS',
    canChange: 1,
    desc: 'Tài khoản REG trắng thông tin sở hữu trang phục bậc SSS hiếm, hiệu ứng biến về độc quyền.',
    sold: 0,
    sort: 2,
  });

  await insertProduct({
    groupId: g3,
    name: 'TÚI MÙ TRẮNG CƠ BẢN',
    slug: 'tui-mu-trang-co-ban',
    price: 69000,
    origPrice: 120000,
    image: '/art/demo-acc.jpg',
    type: 'blind_bag',
    accType: 'tui_mu',
    catTag: 'type1',
    badge: 'TÚI MÙ • ĐỔI ĐƯỢC MK',
    canChange: 1,
    desc: '100% tài khoản trắng thông tin, đổi được mật khẩu ngay lập tức. Nhận ngẫu nhiên hoặc xem chi tiết từng túi.',
    sold: 0,
    sort: 1,
    active: 0,
  });

  await insertProduct({
    groupId: g3,
    name: 'TÚI MÙ SKIN SSS HOÀNG KIM',
    slug: 'tui-mu-hoang-kim-150k',
    price: 150000,
    origPrice: 280000,
    image: '/art/demo-acc.jpg',
    type: 'blind_bag',
    accType: 'tui_mu',
    catTag: 'type2',
    badge: 'TÚI MÙ • TỈ LỆ NỔ SSS',
    canChange: 1,
    desc: 'Túi mù hạng cao cấp, cam kết nhiều skin hiếm, đổi được mật khẩu.',
    sold: 0,
    sort: 2,
    active: 0,
  });

  await insertProduct({
    groupId: g4,
    name: 'CÀY THUÊ RANK SIÊU TỐC',
    slug: 'cay-thue-rank-sieu-toc',
    price: 120000,
    origPrice: 160000,
    image: '/art/service-rank.svg',
    type: 'service',
    accType: 'log',
    catTag: 'type2',
    badge: 'UY TÍN • BẢO MẬT',
    canChange: 1,
    desc: 'Dịch vụ cày rank an toàn không dùng phần mềm thứ 3. Hoàn thành trong 24h - 48h.',
    sold: 0,
    sort: 1,
    active: 1,
  });

  await insertProduct({
    groupId: g4,
    name: 'GÓI QUÂN HUY / VẬT PHẨM VIP',
    slug: 'goi-quan-huy-vat-pham-vip',
    price: 100000,
    origPrice: 115000,
    image: '/art/item-gem.svg',
    type: 'item',
    accType: 'reg',
    catTag: 'type1',
    badge: 'GIAO TRONG 5 PHÚT',
    canChange: 1,
    desc: 'Nạp vật phẩm chính hãng qua UID, an toàn tuyệt đối.',
    sold: 0,
    sort: 2,
    active: 1,
  });
}
