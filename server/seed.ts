import { db } from './db.ts';
import { encryptSensitive, hashPassword } from './security.ts';

async function upsertSetting(key: string, value: string): Promise<void> {
  await db.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`,
    [key, value]
  );
}

export async function seedIfEmpty(): Promise<void> {
  await db.init();
  const countRow = await db.queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM users`);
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
        title: 'NẠP THẺ CÀO & PERFECT MONEY',
        subtitle: 'CỘNG SỐ DƯ NHANH CHÓNG • HỆ THỐNG POSTGRESQL AN TOÀN',
        badge: 'HỖ TRỢ 24/7',
        cta: 'XEM CHÍNH SÁCH',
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
    pm_account: 'U12345678',
    pm_usd_rate: '25000',
    bank_name: 'Ngân hàng Quốc Tế Việt Nam (VIB)',
    bank_bin: '970441',
    bank_account_no: '0855809219',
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

  const insertUser = async (
    username: string,
    email: string,
    pass: string,
    balance: number,
    comm: number,
    role: 'member' | 'admin',
    refCode: string,
    refBy: number | null
  ): Promise<number> => {
    const r = await db.queryOne<{ id: number }>(
      `INSERT INTO users (username, email, password_hash, balance, commission_balance, role, ref_code, referred_by, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active') RETURNING id`,
      [username, email, hashPassword(pass), balance, comm, role, refCode, refBy]
    );
    return r!.id;
  };

  const adminId = await insertUser('admin', 'admin@nexusgame.vn', 'admin123', 5000000, 0, 'admin', 'ADMINVIP', null);
  const memberId = await insertUser('member', 'member@nexusgame.vn', '123456', 1500000, 125000, 'member', 'NEXUS01', null);
  const u3 = await insertUser('quanghuy99', 'huy@example.com', '123456', 320000, 0, 'member', 'HUY99', memberId);
  const u4 = await insertUser('thienlongpro', 'long@example.com', '123456', 180000, 0, 'member', 'LONGPRO', memberId);
  const u5 = await insertUser('tunguyen2026', 'tu@example.com', '123456', 95000, 0, 'member', 'TU2026', null);
  const u6 = await insertUser('thanhtam88', 'tam@example.com', '123456', 50000, 0, 'member', 'TAM88', null);
  const u7 = await insertUser('levanminh', 'minh@example.com', '123456', 240000, 0, 'member', 'MINH99', null);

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

  const prodLogMaster = await insertProduct({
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
    sold: 18,
    sort: 1,
  });

  const prodRegSS = await insertProduct({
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
    sold: 215,
    sort: 1,
  });

  const prodRegSSS = await insertProduct({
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
    sold: 92,
    sort: 2,
  });

  const prodTuiMuBasic = await insertProduct({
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
    sold: 142,
    sort: 1,
  });

  const prodTuiMuVip = await insertProduct({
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
    sold: 73,
    sort: 2,
  });

  const prodService = await insertProduct({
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
    sold: 47,
    sort: 1,
    active: 0,
  });

  const prodItem = await insertProduct({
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
    sold: 95,
    sort: 2,
    active: 0,
  });

  const insertStock = async (s: {
    productId: number;
    code: string;
    accType: 'reg' | 'log' | 'tui_mu';
    label: string;
    rank: string;
    skins: number;
    champs: number;
    price: number;
    cred: string;
    note: string;
    status?: 'available' | 'sold';
  }): Promise<number> => {
    const r = await db.queryOne<{ id: number }>(
      `INSERT INTO stock_items (product_id, item_code, account_type, label, rank_info, skins_count, champions_count, price, data_enc, preview_image, note, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '/art/demo-acc.jpg', $10, $11) RETURNING id`,
      [
        s.productId,
        s.code,
        s.accType,
        s.label,
        s.rank,
        s.skins,
        s.champs,
        s.price,
        encryptSensitive(s.cred),
        s.note,
        s.status || 'available',
      ]
    );
    return r!.id;
  };

  // Demo LOG Accounts (all placed in master "acc liên quân log", spanning all 4 price tiers)
  const logAccounts = [
    {
      productId: prodLogMaster,
      code: '11020001',
      price: 750000,
      rank: 'Tinh Anh II',
      champs: 95,
      skins: 185,
      cred: 'shopminh5_log_11020001|Log750k#01',
      note: 'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    },
    {
      productId: prodLogMaster,
      code: '22030002',
      price: 2200000,
      rank: 'Cao Thủ 18*',
      champs: 112,
      skins: 260,
      cred: 'shopminh5_log_22030002|Log2200k#02',
      note: 'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    },
    {
      productId: prodLogMaster,
      code: '74902967',
      price: 4500000,
      rank: 'Cao Thủ 35*',
      champs: 118,
      skins: 310,
      cred: 'shopminh5_log_74902967|Log4500k#03',
      note: 'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    },
    {
      productId: prodLogMaster,
      code: '29461857',
      price: 5400000,
      rank: 'Cao Thủ 30*',
      champs: 120,
      skins: 365,
      cred: 'shopminh5_log_29461857|Log5400k#04',
      note: 'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    },
    {
      productId: prodLogMaster,
      code: '99639158',
      price: 6500000,
      rank: 'Cao Thủ 45*',
      champs: 127,
      skins: 458,
      cred: 'shopminh5_log_99639158|Log6500k#05',
      note: 'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    },
    {
      productId: prodLogMaster,
      code: '40480371',
      price: 7500000,
      rank: 'Chiến Tướng 68*',
      champs: 127,
      skins: 458,
      cred: 'shopminh5_log_40480371|Log7500k#06',
      note: 'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    },
    {
      productId: prodLogMaster,
      code: '10929304',
      price: 8400000,
      rank: 'Thách Đấu 88*',
      champs: 127,
      skins: 510,
      cred: 'shopminh5_log_10929304|Log8400k#07',
      note: 'Hỗ trợ góp 50% nhận acc chơi trước | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    },
  ];

  for (const a of logAccounts) {
    await insertStock({
      productId: a.productId,
      code: a.code,
      accType: 'log',
      label: `Tài khoản #${a.code}`,
      rank: a.rank,
      skins: a.skins,
      champs: a.champs,
      price: a.price,
      cred: a.cred,
      note: a.note,
    });
  }

  // 6 Demo REG Accounts (split across "Acc reg skin bậc SS" and "Acc reg skin bậc SSS")
  const regAccounts = [
    { productId: prodRegSS, code: '31011001', price: 49000, rank: 'Vàng III', champs: 30, skins: 14, cred: 'reg_acc_31011001|RegPass@101' },
    { productId: prodRegSS, code: '31011002', price: 69000, rank: 'Bạch Kim IV', champs: 38, skins: 20, cred: 'reg_acc_31011002|RegPass@102' },
    { productId: prodRegSS, code: '31011003', price: 89000, rank: 'Kim Cương V', champs: 44, skins: 26, cred: 'reg_acc_31011003|RegPass@103' },
    { productId: prodRegSSS, code: '31011004', price: 129000, rank: 'Kim Cương II', champs: 56, skins: 45, cred: 'reg_acc_31011004|RegPass@104' },
    { productId: prodRegSSS, code: '31011005', price: 149000, rank: 'Tinh Anh IV', champs: 64, skins: 58, cred: 'reg_acc_31011005|RegPass@105' },
    { productId: prodRegSSS, code: '31011006', price: 189000, rank: 'Tinh Anh I', champs: 72, skins: 74, cred: 'reg_acc_31011006|RegPass@106' },
  ];

  for (const a of regAccounts) {
    await insertStock({
      productId: a.productId,
      code: a.code,
      accType: 'reg',
      label: `Acc REG #${a.code}`,
      rank: a.rank,
      skins: a.skins,
      champs: a.champs,
      price: a.price,
      cred: a.cred,
      note: 'Trắng thông tin 100% | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    });
  }

  // 6 Demo TÚI MÙ Accounts
  const tuiMuAccounts = [
    { productId: prodTuiMuBasic, code: '55020001', price: 59000, rank: 'Ngẫu nhiên', champs: 45, skins: 35, cred: 'tuimu_55020001|BagPass#201' },
    { productId: prodTuiMuBasic, code: '55020002', price: 69000, rank: 'Ngẫu nhiên', champs: 55, skins: 48, cred: 'tuimu_55020002|BagPass#202' },
    { productId: prodTuiMuBasic, code: '55020003', price: 89000, rank: 'Ngẫu nhiên', champs: 68, skins: 65, cred: 'tuimu_55020003|BagPass#203' },
    { productId: prodTuiMuVip, code: '55020004', price: 129000, rank: 'Tinh Anh+', champs: 82, skins: 95, cred: 'tuimu_55020004|BagPass#204' },
    { productId: prodTuiMuVip, code: '55020005', price: 150000, rank: 'Cao Thủ+', champs: 98, skins: 130, cred: 'tuimu_55020005|BagPass#205' },
    { productId: prodTuiMuVip, code: '55020006', price: 199000, rank: 'Cao Thủ+', champs: 112, skins: 175, cred: 'tuimu_55020006|BagPass#206' },
  ];

  for (const a of tuiMuAccounts) {
    await insertStock({
      productId: a.productId,
      code: a.code,
      accType: 'tui_mu',
      label: `Túi Mù #${a.code}`,
      rank: a.rank,
      skins: a.skins,
      champs: a.champs,
      price: a.price,
      cred: a.cred,
      note: 'Tỉ lệ nổ Skin SS / SSS cao | Ấn thẳng vào ảnh để xem rõ hơn | Thông tin Đổi được Mật khẩu và số điện thoại',
    });
  }

  // 6. Approved deposits
  const topDeposits = [
    { uid: u3, amount: 8650000, method: 'perfect_money', detail: { batch: 'PM9981234', account: 'U8812341' }, masked: 'PM #PM998***' },
    { uid: u4, amount: 7500000, method: 'perfect_money', detail: { batch: 'PM9981102', account: 'U7732109' }, masked: 'PM #PM998***' },
    { uid: u5, amount: 5000000, method: 'card', detail: { telco: 'Viettel', serial: '100099112233', code: '881122334455' }, masked: 'Viettel • 100099***' },
    { uid: u6, amount: 2700000, method: 'card', detail: { telco: 'Mobifone', serial: '200088112233', code: '771122334455' }, masked: 'Mobifone • 200088***' },
    { uid: u7, amount: 2550000, method: 'perfect_money', detail: { batch: 'PM9974421', account: 'U6654120' }, masked: 'PM #PM997***' },
    { uid: memberId, amount: 1500000, method: 'card', detail: { telco: 'Viettel', serial: '100077665544', code: '998877665544' }, masked: 'Viettel • 100077***' },
  ];
  for (const d of topDeposits) {
    await db.query(
      `INSERT INTO deposits (user_id, method, amount, usd_amount, detail_enc, detail_masked, status, admin_note)
       VALUES ($1, $2, $3, $4, $5, $6, 'approved', 'Đã duyệt tự động')`,
      [
        d.uid,
        d.method,
        d.amount,
        d.method === 'perfect_money' ? Number((d.amount / 25000).toFixed(2)) : null,
        encryptSensitive(JSON.stringify(d.detail)),
        d.masked,
      ]
    );
  }
  await db.query(
    `INSERT INTO deposits (user_id, method, amount, usd_amount, detail_enc, detail_masked, status)
     VALUES ($1, 'card', 200000, NULL, $2, 'Viettel • 100055***', 'pending')`,
    [memberId, encryptSensitive(JSON.stringify({ telco: 'Viettel', serial: '100055443322', code: '112233445566778' }))]
  );

  const recentFeed = [
    { uid: u3, pid: prodLogMaster, code: '#8915072', price: 2500000, accType: 'log' as const },
    { uid: u4, pid: prodTuiMuBasic, code: '#2421454', price: 69000, accType: 'tui_mu' as const },
    { uid: u5, pid: prodTuiMuVip, code: '#7220267', price: 150000, accType: 'tui_mu' as const },
    { uid: memberId, pid: prodRegSS, code: '#8810141', price: 69000, accType: 'reg' as const },
  ];
  for (const r of recentFeed) {
    const sid = await insertStock({
      productId: r.pid,
      code: r.code.replace('#', ''),
      accType: r.accType,
      label: `ACC ${r.code}`,
      rank: 'Cao Thủ',
      skins: 85,
      champs: 92,
      price: r.price,
      cred: `sold_${r.code.replace('#', '')}|DemoPass#2026`,
      note: 'Đã bán tự động',
      status: 'sold',
    });
    const ord = await db.queryOne<{ id: number }>(
      `INSERT INTO orders (order_code, user_id, product_id, price, stock_item_id, status, note)
       VALUES ($1, $2, $3, $4, $5, 'completed', 'Giao tự động') RETURNING id`,
      [r.code, r.uid, r.pid, r.price, sid]
    );
    await db.query(`UPDATE stock_items SET order_id = $1 WHERE id = $2`, [ord!.id, sid]);
  }

  await db.query(
    `INSERT INTO transactions (user_id, amount, note, balance_after)
     VALUES ($1, 1549000, 'Nạp thẻ cào Viettel (Đã duyệt)', 1549000),
            ($1, -49000, 'Mua tài khoản REG (#8810141)', 1500000)`,
    [memberId]
  );

  await db.query(
    `INSERT INTO service_orders (order_code, user_id, product_id, target_info, price, status, admin_note)
     VALUES ('#SV10021', $1, $2, 'UID: 88192011 - Leo Tinh Anh -> Cao Thủ', 120000, 'processing', 'Đang tiến hành cày rank')`,
    [memberId, prodService]
  );

  await db.query(
    `INSERT INTO item_orders (order_code, user_id, product_id, quantity, target_info, price, status)
     VALUES ('#IT20045', $1, $2, 1, 'UID: 88192011 - Gói Quân Huy VIP', 100000, 'completed')`,
    [memberId, prodItem]
  );

  await db.query(
    `INSERT INTO item_logs (user_id, item_name, change_qty, note)
     VALUES ($1, 'Quân Huy VIP', 500, 'Cộng từ đơn hàng #IT20045')`,
    [memberId]
  );

  await db.query(
    `INSERT INTO reward_withdrawals (user_id, pool_type, reward_name, target_info, status, admin_note)
     VALUES ($1, 'game_reward', 'Rút 200 Quân Huy Trò Chơi', 'UID: 88192011', 'pending', ''),
            ($1, 'old_warehouse', 'Rút Quà Kho Cũ - Thẻ Đổi Tên', 'UID: 88192011', 'approved', 'Đã trao thành công')`,
    [memberId]
  );

  await db.query(
    `INSERT INTO affiliate_payouts (user_id, amount, receive_info, status)
     VALUES ($1, 50000, 'Quy đổi về số dư shop', 'approved')`,
    [memberId]
  );

  await db.query(
    `INSERT INTO news (title, slug, summary, body, thumbnail, views) VALUES
     ('Hướng dẫn bảo mật & đổi mật khẩu tài khoản sau khi mua', 'huong-dan-bao-mat-doi-mat-khau', 'Các bước bắt buộc để bảo vệ tài khoản game ngay sau khi nhận tài khoản|mật khẩu.', '1. Đăng nhập vào cổng quản lý tài khoản.\n2. Đổi mật khẩu và số điện thoại mới ngay.\n3. Liên hệ Zalo hỗ trợ nếu bạn cần trả góp 50%.', '/art/news-security.svg', 1240),
     ('Chính sách hỗ trợ trả góp 50% nhận acc chơi trước', 'chinh-sach-tra-gop-50-phan-tram', 'Hướng dẫn mua trả góp qua Zalo khi số dư chưa đủ thanh toán toàn bộ giá trị tài khoản.', 'Khi bạn muốn mua tài khoản giá trị cao nhưng số dư chưa đủ, chỉ cần nhấn nút Liên hệ trả góp trên màn hình checkout để được kết nối trực tiếp Zalo chủ shop.', '/art/news-policy.svg', 892),
     ('Sự kiện Đua TOP Nạp Tháng 12 - Nhận ngay quà VIP', 'su-kien-dua-top-nap-thang-12', 'Top 3 thành viên có tổng nạp cao nhất tháng nhận thưởng cộng thẳng số dư.', 'Bảng xếp hạng Top Nạp cập nhật tự động theo thời gian thực ngay tại trang chủ.', '/art/news-event.svg', 635)`
  );

  await db.query(
    `INSERT INTO admin_logs (admin_id, admin_username, action, target, detail)
     VALUES ($1, 'admin', 'INIT_POSTGRES', 'system', 'Khởi tạo cơ sở dữ liệu PostgreSQL và 18 tài khoản demo (6 reg, 6 log, 6 túi mù)')`,
    [adminId]
  );
}
