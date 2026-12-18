// Đơn mua trên trang bán (ban-khoa-hoc-tu-dong.vercel.app).
// Khách thanh toán xong (SePay đã xác nhận tiền về) được đưa tới /register?order=KHxxxxxxxx.
// Khi đăng ký bằng đúng số điện thoại đã dùng lúc mua, tài khoản được kích hoạt ngay, không chờ duyệt.
const db = require('../db');

const SALES_SITE = (process.env.SALES_SITE_URL || 'https://ban-khoa-hoc-tu-dong.vercel.app').replace(/\/$/, '');
const CODE_RE = /^KH[A-Z0-9]{8}$/;

function normalizeOrderCode(input) {
  const code = String(input || '').trim().toUpperCase();
  return CODE_RE.test(code) ? code : '';
}

// Hỏi trang bán: đơn này đã thanh toán đủ chưa, số điện thoại có khớp không.
// Trả { ok: false } nếu không hỏi được (mạng lỗi) — khi đó đăng ký theo cách cũ (chờ duyệt).
async function verifySaleOrder(code, phone) {
  try {
    const url = `${SALES_SITE}/api/orders/${encodeURIComponent(code)}/verify?phone=${encodeURIComponent(phone)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' } });
    if (res.status === 404) return { ok: true, found: false, paid: false, phoneMatch: false };
    if (!res.ok) return { ok: false };
    const d = await res.json();
    return { ok: true, found: true, paid: Boolean(d.paid), phoneMatch: Boolean(d.phoneMatch) };
  } catch (err) {
    console.error('[sale-orders] Không kiểm tra được đơn', code, err.message);
    return { ok: false };
  }
}

// Mỗi đơn chỉ kích hoạt được một tài khoản (lưu trong bảng settings, không cần thêm bảng mới).
const usedKey = code => `sale_order_${code}`;

async function isOrderUsed(code) {
  return Boolean(await db.get('SELECT 1 AS x FROM settings WHERE name = ?', [usedKey(code)]));
}

async function markOrderUsed(code, userId) {
  if (await isOrderUsed(code)) return;
  await db.run('INSERT INTO settings (name, value) VALUES (?, ?)', [usedKey(code), JSON.stringify({ userId, at: new Date().toISOString() })]);
}

// Lấy thông tin tài khoản tạo sẵn của đơn đã trả (số điện thoại, mật khẩu) để vào học ngay.
async function fetchSaleAccount(code) {
  try {
    const res = await fetch(`${SALES_SITE}/api/orders/${encodeURIComponent(code)}/account`, {
      signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' },
    });
    if (res.status === 404) return { ok: true, paid: false };
    if (!res.ok) return { ok: false };
    const d = await res.json();
    return { ok: true, ...d };
  } catch (err) {
    console.error('[sale-orders] Không lấy được tài khoản của đơn', code, err.message);
    return { ok: false };
  }
}

module.exports = { SALES_SITE, normalizeOrderCode, verifySaleOrder, isOrderUsed, markOrderUsed, fetchSaleAccount };
