// Đọc & cache bảng phân quyền từ Lark Base qua bot KT Group.
// Các cột chính: Tài khoản Lark, Trạng thái tài khoản, Role_Blog (đổi tên được trong .env).
import {
  BASE_READY,
  COLS,
  ACTIVE_STATUSES,
  ADMIN_ROLES,
  USER_ROLES,
  ACCOUNTS_CACHE_TTL_MS,
  BOTS,
  normText,
} from '../config.js';
import { listAllBaseRecords, listBaseFields } from '../lark.js';
import { people, text } from '../utils/cells.js';
import { httpError } from '../utils/errors.js';

let cache = { rows: [], fields: [], fetchedAt: 0 };

export function resolveRole(rawRole) {
  const key = normText(rawRole);
  if (!key) return null;
  if (ADMIN_ROLES.has(key)) return 'admin';
  if (USER_ROLES.has(key)) return 'user';
  return null;
}

export function isStatusActive(rawStatus) {
  const key = normText(rawStatus);
  return Boolean(key && ACTIVE_STATUSES.has(key));
}

function extractEmails(str) {
  return String(str || '')
    .split(/[,;\s]+/)
    .map((x) => x.trim().toLowerCase())
    .filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
}

export function normalizeAccountRecord(item) {
  const f = item?.fields || {};
  const accRaw = f[COLS.account];
  const accPeople = people(accRaw);
  const accText = text(accRaw);
  const firstPerson = accPeople[0] || null;

  const emails = new Set([
    ...extractEmails(text(f[COLS.email])),
    ...extractEmails(accText),
    ...accPeople.map((p) => p.email).filter(Boolean),
  ]);

  const rawStatus = text(f[COLS.status]);
  const rawRole = text(f[COLS.role]);

  // Cột Open ID riêng cho từng bot phụ, ví dụ: "Open ID KT Group 1"
  const altOpenIds = {};
  for (const bot of BOTS) {
    if (bot.primary) continue;
    const exactCol = `${COLS.openIdPrefix} ${bot.label}`;
    const v = text(f[exactCol]);
    if (v) altOpenIds[bot.key] = v;
  }

  return {
    recordId: item?.record_id || '',
    accountText: accText,
    openId: firstPerson?.id || (/^ou_[a-zA-Z0-9]+$/.test(accText) ? accText : ''),
    unionId: firstPerson?.unionId || (/^on_[a-zA-Z0-9]+$/.test(accText) ? accText : ''),
    userId: firstPerson?.userId || '',
    emails: [...emails],
    altOpenIds,
    rawStatus,
    isActive: isStatusActive(rawStatus),
    rawRole,
    role: resolveRole(rawRole), // 'admin' | 'user' | null
    name: text(f[COLS.name]) || firstPerson?.name || '',
    dept: text(f[COLS.dept]),
    company: text(f[COLS.company]),
    avatar: firstPerson?.avatar || '',
  };
}

export function matchAccount(rows, bot, larkUser) {
  const openId = String(larkUser?.open_id || '').trim();
  const unionId = String(larkUser?.union_id || '').trim();
  const userId = String(larkUser?.user_id || '').trim();
  const mails = [larkUser?.enterprise_email, larkUser?.email]
    .map((m) => String(m || '').trim().toLowerCase())
    .filter(Boolean);
  const botLabelNorm = normText(bot?.label || '');

  // 1. Ưu tiên khớp chính xác open_id (bot KT Group) hoặc cột "Open ID <bot>" (bot phụ 1/2/3)
  let exact = null;
  if (bot?.primary && openId) {
    exact = rows.find((r) => r.openId === openId || r.accountText === openId);
  } else if (!bot?.primary && openId) {
    exact = rows.find((r) => r.altOpenIds[bot.key] === openId);
  }
  if (exact) return exact;

  // 2. Khớp chéo giữa 4 bot qua union_id / user_id / email
  const crossMatches = rows.filter((r) => {
    const byUnion = unionId && r.unionId && r.unionId === unionId;
    const byUser = userId && r.userId && r.userId === userId;
    const byMail = mails.length > 0 && r.emails.some((m) => mails.includes(m));
    return Boolean(byUnion || byUser || byMail);
  });

  if (crossMatches.length <= 1) return crossMatches[0] || null;
  // Nếu trùng email ở nhiều dòng, ưu tiên dòng có cột Công ty khớp bot đăng nhập
  const sameCompany = crossMatches.find((r) => r.company && normText(r.company) === botLabelNorm);
  return sameCompany || crossMatches[0];
}

// Chỉ các cột này được phép đọc từ bảng nhân sự.
export function allowedColumns() {
  const openIdCols = BOTS.filter((b) => !b.primary).map((b) => `${COLS.openIdPrefix} ${b.label}`);
  return [COLS.account, COLS.status, COLS.role, COLS.name, COLS.dept, COLS.company, COLS.email, ...openIdCols];
}

export async function loadAccounts({ force = false } = {}) {
  if (!BASE_READY) {
    throw httpError(
      'Chưa cấu hình đầy đủ bot KT Group, BASE_TOKEN hoặc TABLE_ACCOUNTS trong file .env.',
      503
    );
  }
  const fresh = !force && cache.fetchedAt > 0 && Date.now() - cache.fetchedAt < ACCOUNTS_CACHE_TTL_MS;
  if (fresh) return cache;

  // Lark báo lỗi nếu yêu cầu cột không tồn tại, nên chỉ xin các cột được phép VÀ đang có trong bảng.
  const existing = new Set((await listBaseFields()).map((x) => x.field_name));
  const missing = [COLS.account, COLS.status, COLS.role].filter((c) => !existing.has(c));
  if (missing.length) {
    throw httpError(`Bảng Lark Base thiếu cột bắt buộc: ${missing.join(', ')}.`, 503);
  }
  const columns = allowedColumns().filter((c) => existing.has(c));
  const rawRecords = await listAllBaseRecords(columns);

  cache = {
    rows: rawRecords.map(normalizeAccountRecord),
    fields: columns,
    fetchedAt: Date.now(),
  };
  return cache;
}

export function summarizeAccounts(data) {
  const rows = data.rows || [];
  const fieldSet = new Set(data.fields || []);
  return {
    total: rows.length,
    active: rows.filter((r) => r.isActive).length,
    inactive: rows.filter((r) => !r.isActive).length,
    admins: rows.filter((r) => r.isActive && r.role === 'admin').length,
    users: rows.filter((r) => r.isActive && r.role === 'user').length,
    invalidRole: rows.filter((r) => r.isActive && !r.role).length,
    fetchedAt: data.fetchedAt,
    requiredColumns: [
      { key: 'account', expected: COLS.account, found: fieldSet.size ? fieldSet.has(COLS.account) : null },
      { key: 'status', expected: COLS.status, found: fieldSet.size ? fieldSet.has(COLS.status) : null },
      { key: 'role', expected: COLS.role, found: fieldSet.size ? fieldSet.has(COLS.role) : null },
    ],
    optionalColumns: [
      { key: 'name', expected: COLS.name, found: fieldSet.size ? fieldSet.has(COLS.name) : null },
      { key: 'dept', expected: COLS.dept, found: fieldSet.size ? fieldSet.has(COLS.dept) : null },
      { key: 'company', expected: COLS.company, found: fieldSet.size ? fieldSet.has(COLS.company) : null },
      { key: 'email', expected: COLS.email, found: fieldSet.size ? fieldSet.has(COLS.email) : null },
    ],
  };
}
