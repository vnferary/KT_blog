import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const env = (k, def = '') => String(process.env[k] ?? def).trim();
const listEnv = (k, def) =>
  env(k, def)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export const normText = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFC')
    .replace(/\s+/g, ' ');

export const PORT = Number(env('PORT', '3100')) || 3100;
export const PUBLIC_URL = env('PUBLIC_URL', `http://localhost:${PORT}`).replace(/\/+$/, '');
export const COOKIE_SECURE = env('SESSION_COOKIE_SECURE', 'false').toLowerCase() === 'true' || PUBLIC_URL.startsWith('https://');

export const LARK_API_ORIGIN = env('LARK_API_ORIGIN', 'https://open.larksuite.com').replace(/\/+$/, '');
export const LARK_API_BASE = `${LARK_API_ORIGIN}/open-apis`;
export const LARK_AUTH_ORIGIN = env('LARK_AUTH_ORIGIN', 'https://accounts.larksuite.com').replace(/\/+$/, '');
export const LARK_AUTH_URL = `${LARK_AUTH_ORIGIN}/open-apis/authen/v1/authorize`;
export const LARK_SCOPE = env('LARK_SCOPE', '');
// Bot KT Group 1/2/3 ở tenant khác nên Open ID khác: cần email để đối chiếu với bảng nhân sự.
export const LARK_SUB_SCOPE = env('LARK_SUB_SCOPE', 'contact:user.email:readonly');

// 4 bot Lark: bot đầu tiên (KT Group) là bot chính dùng tenant token đọc Lark Base.
export const BOTS = [
  {
    key: 'kt-group',
    label: 'KT Group',
    envPrefix: 'LARK_KT_GROUP',
    primary: true,
    id: env('LARK_KT_GROUP_APP_ID'),
    secret: env('LARK_KT_GROUP_APP_SECRET'),
  },
  {
    key: 'kt-group-1',
    label: 'KT Group 1',
    envPrefix: 'LARK_KT_GROUP_1',
    primary: false,
    id: env('LARK_KT_GROUP_1_APP_ID'),
    secret: env('LARK_KT_GROUP_1_APP_SECRET'),
  },
  {
    key: 'kt-group-2',
    label: 'KT Group 2',
    envPrefix: 'LARK_KT_GROUP_2',
    primary: false,
    id: env('LARK_KT_GROUP_2_APP_ID'),
    secret: env('LARK_KT_GROUP_2_APP_SECRET'),
  },
  {
    key: 'kt-group-3',
    label: 'KT Group 3',
    envPrefix: 'LARK_KT_GROUP_3',
    primary: false,
    id: env('LARK_KT_GROUP_3_APP_ID'),
    secret: env('LARK_KT_GROUP_3_APP_SECRET'),
  },
].map((b) => ({ ...b, scope: b.primary ? LARK_SCOPE : LARK_SUB_SCOPE, configured: Boolean(b.id && b.secret) }));

export const PRIMARY_BOT = BOTS[0];
export const botByKey = (key) => BOTS.find((b) => b.key === String(key || '').trim().toLowerCase()) || null;

export const BASE_TOKEN = env('BASE_TOKEN');
export const TABLE_ACCOUNTS = env('TABLE_ACCOUNTS');
export const TABLE_DEPARTMENTS = env('TABLE_DEPARTMENTS', 'tblW7WEpfpjtQirN');
export const BASE_READY = Boolean(PRIMARY_BOT.configured && BASE_TOKEN && TABLE_ACCOUNTS);

export const COLS = {
  account: env('COL_ACCOUNT', 'Tài khoản Lark'),
  status: env('COL_STATUS', 'Trạng thái tài khoản'),
  role: env('COL_ROLE', 'Role_Blog'),
  name: env('COL_NAME', 'Họ và tên'),
  dept: env('COL_DEPT', 'Phòng ban'),
  company: env('COL_COMPANY', 'Công ty'),
  email: env('COL_EMAIL', 'Email cá nhân'),
  openIdPrefix: env('COL_OPEN_ID_PREFIX', 'Open ID'),
};

export const DEPT_COLS = {
  code: env('COL_DEPT_CODE', 'Mã phòng ban'),
  name: env('COL_DEPT_NAME', 'Tên phòng ban'),
  lark: env('COL_DEPT_LARK', 'Lark'),
  status: env('COL_DEPT_STATUS', 'Trạng thái phòng ban'),
};

export const ACTIVE_STATUSES = new Set(
  listEnv('ACTIVE_STATUS_VALUES', 'đang làm việc,hoạt động,active,on,kích hoạt,đang hoạt động').map(normText)
);
export const ADMIN_ROLES = new Set(
  listEnv('ADMIN_ROLE_VALUES', 'admin,quản trị,quản trị viên,biên tập,editor').map(normText)
);
export const USER_ROLES = new Set(
  listEnv('USER_ROLE_VALUES', 'user,nhân viên,xem,viewer,member').map(normText)
);

export const ACCOUNTS_CACHE_TTL_MS = Math.max(10, Number(env('ACCOUNTS_CACHE_TTL_SEC', '60')) || 60) * 1000;
export const ALLOW_DEV_LOGIN = env('ALLOW_DEV_LOGIN', 'false').toLowerCase() === 'true';

export const CATEGORIES = [
  'Tin công ty',
  'Văn hóa & Sự kiện',
  'Chính sách HCNS',
  'Vinh danh',
  'Góc chia sẻ',
];

export const ROLE_LABELS = {
  admin: 'Admin',
  user: 'User',
};
