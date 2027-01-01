// Quản lý phiên đăng nhập trong bộ nhớ (cookie HttpOnly, SameSite=Lax).
import crypto from 'node:crypto';
import { COOKIE_SECURE } from './config.js';

const sessions = new Map();
const SESSION_COOKIE = 'kt_blog_sid';

export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function setCookie(res, name, value, maxAgeSec) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (COOKIE_SECURE) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(prev ? [].concat(prev) : []), parts.join('; ')]);
}

export function getSession(req) {
  const sid = parseCookies(req)[SESSION_COOKIE];
  const sess = sid ? sessions.get(sid) : null;
  if (!sess) return null;
  if (sess.exp <= Date.now()) {
    sessions.delete(sid);
    return null;
  }
  return sess;
}

export function createSession(res, payload) {
  const sid = crypto.randomBytes(32).toString('hex');
  const ttlSec = Math.max(60, Math.min(Number(payload.ttlSec) || 7200, 7200));
  const sess = {
    openId: payload.openId,
    name: payload.name,
    email: payload.email || '',
    avatar: payload.avatar || '',
    dept: payload.dept || '',
    company: payload.company || '',
    botKey: payload.botKey || '',
    botLabel: payload.botLabel || '',
    role: payload.role, // 'admin' | 'user'
    isDevPreview: Boolean(payload.isDevPreview),
    exp: Date.now() + ttlSec * 1000,
  };
  sessions.set(sid, sess);
  setCookie(res, SESSION_COOKIE, sid, ttlSec);
  return sess;
}

export function destroySession(req, res) {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (sid) sessions.delete(sid);
  setCookie(res, SESSION_COOKIE, '', 0);
}

export function publicUser(sess) {
  if (!sess) return null;
  return {
    name: sess.name,
    email: sess.email,
    avatar: sess.avatar,
    dept: sess.dept,
    company: sess.company,
    botKey: sess.botKey,
    botLabel: sess.botLabel,
    role: sess.role,
    isAdmin: sess.role === 'admin',
    isDevPreview: sess.isDevPreview,
  };
}

export function requireAuthApi(req, res, next) {
  const sess = getSession(req);
  if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
  req.user = sess;
  next();
}

export function requireAdminApi(req, res, next) {
  const sess = getSession(req);
  if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
  if (sess.role !== 'admin') return res.status(403).json({ error: 'Tài khoản của bạn chỉ có quyền xem (User), không có quyền đăng/chỉnh sửa bài.' });
  req.user = sess;
  next();
}

export function requireAuthPage(req, res, next) {
  const sess = getSession(req);
  if (!sess) {
    const nextUrl = encodeURIComponent(req.originalUrl || '/');
    return res.redirect(`/login?next=${nextUrl}`);
  }
  req.user = sess;
  next();
}

export function requireAdminPage(req, res, next) {
  const sess = getSession(req);
  if (!sess) return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl || '/admin')}`);
  if (sess.role !== 'admin') {
    return res.status(403).render('error', {
      title: 'Không có quyền truy cập',
      message: 'Tài khoản của bạn đang ở quyền User (chỉ xem). Khu vực quản trị & đăng bài chỉ dành cho Admin.',
      code: '',
      user: publicUser(sess),
    });
  }
  req.user = sess;
  next();
}

setInterval(() => {
  const now = Date.now();
  for (const [sid, sess] of sessions) {
    if (sess.exp <= now) sessions.delete(sid);
  }
}, 600_000).unref();
