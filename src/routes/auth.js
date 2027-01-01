import express from 'express';
import crypto from 'node:crypto';
import {
  LARK_AUTH_URL,
  PUBLIC_URL,
  PRIMARY_BOT,
  ALLOW_DEV_LOGIN,
  COLS,
} from '../config.js';
import { exchangeOAuthCode, fetchLarkUserInfo } from '../lark.js';
import { parseCookies, setCookie, createSession, destroySession } from '../session.js';
import { loadAccounts, matchAccount } from '../services/accounts.js';
import { findDepartment, inDepartment } from '../services/departments.js';

const router = express.Router();
const CALLBACK_URL = `${PUBLIC_URL}/auth/callback`;
const SAFE_NEXT = /^\/[a-zA-Z0-9\-/_?=&%]{0,120}$/;

const safeNextPath = (raw) => {
  const s = String(raw || '').trim();
  return SAFE_NEXT.test(s) && !s.startsWith('//') ? s : '/';
};

const renderFail = (res, message, code = '', status = 403) =>
  res.status(status).render('error', { title: 'Không đăng nhập được', message, code, user: null });

// 1. Phòng ban được chọn → tra Base xem thuộc Lark nào → OAuth bằng bot của Lark đó.
//    Không có phòng ban: chỉ cho phép bot chính KT Group.
router.get('/login', async (req, res) => {
  const deptCode = String(req.query.dept || '').trim();
  let bot = PRIMARY_BOT;
  if (deptCode) {
    let dept;
    try {
      dept = await findDepartment(deptCode);
    } catch (e) {
      return renderFail(res, `Chưa đọc được danh sách phòng ban từ Lark Base: ${e.message}`, '', 503);
    }
    if (!dept) return renderFail(res, 'Phòng ban không tồn tại hoặc đã ngừng hoạt động.', '', 404);
    if (!dept.bot) return renderFail(res, `Phòng ${dept.name} chưa được gán Lark hợp lệ trong Base.`, '', 503);
    bot = dept.bot;
  } else if (req.query.bot !== PRIMARY_BOT.key) {
    return res.redirect('/login');
  }
  const next = safeNextPath(req.query.next);
  setCookie(res, 'kt_after_login', next, 900);

  if (!bot.configured) {
    return renderFail(
      res,
      `Bot "${bot.label}" chưa được điền App ID / App Secret trong file .env.`,
      '',
      503
    );
  }

  const state = crypto.randomBytes(16).toString('hex');
  setCookie(res, 'kt_oauth_state', state, 600);
  setCookie(res, 'kt_oauth_dept', deptCode, 600);

  const authUrl = new URL(LARK_AUTH_URL);
  authUrl.searchParams.set('client_id', bot.id);
  authUrl.searchParams.set('redirect_uri', CALLBACK_URL);
  if (bot.scope) authUrl.searchParams.set('scope', bot.scope);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('response_type', 'code');
  res.redirect(authUrl.toString());
});

// 2. Callback từ Lark → xác thực → đọc bảng Lark Base qua KT Group → phân quyền admin/user
router.get('/callback', async (req, res) => {
  const { code, state, error } = req.query;
  const cookies = parseCookies(req);
  if (error) return renderFail(res, `Bạn đã hủy cấp quyền hoặc Lark trả lỗi: ${error}`);
  if (!code || !state || state !== cookies.kt_oauth_state) {
    return renderFail(res, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.');
  }

  let dept = null;
  if (cookies.kt_oauth_dept) {
    try {
      dept = await findDepartment(cookies.kt_oauth_dept);
    } catch (e) {
      return renderFail(res, `Chưa đọc được danh sách phòng ban từ Lark Base: ${e.message}`, '', 503);
    }
    if (!dept) return renderFail(res, 'Phòng ban đã chọn không còn hợp lệ. Vui lòng chọn lại.');
  }
  const bot = dept ? dept.bot : PRIMARY_BOT;
  if (!bot || !bot.configured) {
    return renderFail(res, 'Bot đăng nhập không hợp lệ hoặc chưa cấu hình trong .env.');
  }

  try {
    const tokenResp = await exchangeOAuthCode(bot, String(code), CALLBACK_URL);
    const larkUser = await fetchLarkUserInfo(tokenResp.access_token);

    let data;
    try {
      data = await loadAccounts();
    } catch (e) {
      return renderFail(
        res,
        `Bot KT Group chưa đọc được bảng phân quyền trên Lark Base. Vui lòng kiểm tra BASE_TOKEN, TABLE_ACCOUNTS và quyền Base của app KT Group. Chi tiết: ${e.message}`,
        '',
        503
      );
    }

    // Chỉ đối chiếu với nhân sự thuộc đúng phòng ban đã chọn
    const findAccount = (rows) => matchAccount(dept ? rows.filter((r) => inDepartment(r, dept)) : rows, bot, larkUser);
    let account = findAccount(data.rows);
    if (!account) {
      // Thử làm mới cache 1 lần phòng trường hợp HCNS vừa thêm tài khoản mới
      data = await loadAccounts({ force: true });
      account = findAccount(data.rows);
    }

    if (!account) {
      return renderFail(
        res,
        `Tài khoản Lark của bạn không khớp nhân sự nào thuộc ${dept ? `phòng ${dept.name}` : bot.label}. Kiểm tra lại phòng ban đã chọn. Vui lòng gửi mã Open ID dưới đây cho Admin/HCNS để thêm vào bảng Base.`,
        larkUser.open_id || ''
      );
    }
    if (!account.isActive) {
      return renderFail(
        res,
        `Tài khoản của bạn đang ở trạng thái "${account.rawStatus || 'trống'}" (không được phép truy cập). Vui lòng liên hệ HCNS.`
      );
    }
    if (!account.role) {
      return renderFail(
        res,
        `Cột "${COLS.role}" của bạn đang là "${account.rawRole || 'trống'}" — chỉ chấp nhận quyền Admin hoặc User. Vui lòng liên hệ HCNS kiểm tra lại.`
      );
    }

    createSession(res, {
      openId: larkUser.open_id || account.openId || '',
      name: account.name || larkUser.name || 'Thành viên KT Group',
      email: larkUser.enterprise_email || larkUser.email || account.emails[0] || '',
      avatar: larkUser.avatar_url || account.avatar || '',
      dept: account.dept || '',
      company: account.company || bot.label,
      botKey: bot.key,
      botLabel: bot.label,
      role: account.role,
      ttlSec: Number(tokenResp.expires_in) || 7200,
    });

    setCookie(res, 'kt_oauth_state', '', 0);
    setCookie(res, 'kt_oauth_dept', '', 0);
    if (dept) setCookie(res, 'kt_last_dept', dept.code, 365 * 86400);
    const next = safeNextPath(cookies.kt_after_login);
    setCookie(res, 'kt_after_login', '', 0);
    res.redirect(next);
  } catch (e) {
    console.error('OAuth callback error:', e.message);
    renderFail(res, `Lỗi khi xác thực với Lark: ${e.message}`, '', 502);
  }
});

// 3. Đăng nhập xem thử cục bộ (CHỈ hoạt động khi ALLOW_DEV_LOGIN=true trong .env)
router.post('/dev-login', express.urlencoded({ extended: false }), (req, res) => {
  if (!ALLOW_DEV_LOGIN) return res.status(404).json({ error: 'Tính năng không khả dụng.' });
  const role = req.body.role === 'admin' ? 'admin' : 'user';
  createSession(res, {
    openId: `dev-${role}`,
    name: role === 'admin' ? 'Admin xem thử (Local)' : 'User xem thử (Local)',
    email: role === 'admin' ? 'admin@local.preview' : 'user@local.preview',
    dept: role === 'admin' ? 'Truyền thông nội bộ' : 'Nhân viên',
    company: 'KT Group',
    botKey: 'kt-group',
    botLabel: 'Xem thử local',
    role,
    isDevPreview: true,
    ttlSec: 7200,
  });
  res.redirect(safeNextPath(req.body.next));
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

export default router;
