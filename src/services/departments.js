// Đọc bảng phòng ban: mỗi phòng ban thuộc một Lark (KT Group 1/2/3) → chọn đúng bot đăng nhập.
import { BASE_READY, BASE_TOKEN, TABLE_DEPARTMENTS, DEPT_COLS, ACTIVE_STATUSES, ACCOUNTS_CACHE_TTL_MS, BOTS, normText } from '../config.js';
import { listAllBaseRecords } from '../lark.js';
import { text } from '../utils/cells.js';
import { httpError } from '../utils/errors.js';

let cache = { items: [], fetchedAt: 0 };

export async function loadDepartments() {
  if (!BASE_READY || !TABLE_DEPARTMENTS) throw httpError('Chưa cấu hình bảng phòng ban trong .env.', 503);
  if (cache.fetchedAt && Date.now() - cache.fetchedAt < ACCOUNTS_CACHE_TTL_MS) return cache.items;
  const records = await listAllBaseRecords(Object.values(DEPT_COLS), BASE_TOKEN, TABLE_DEPARTMENTS);
  const items = records
    .map(({ fields: f = {} }) => {
      const larkName = text(f[DEPT_COLS.lark]);
      return {
        code: text(f[DEPT_COLS.code]),
        name: text(f[DEPT_COLS.name]),
        larkName,
        active: ACTIVE_STATUSES.has(normText(text(f[DEPT_COLS.status]))),
        bot: BOTS.find((b) => normText(b.label) === normText(larkName)) || null,
      };
    })
    .filter((d) => d.code && d.name && d.active);
  cache = { items, fetchedAt: Date.now() };
  return items;
}

export async function findDepartment(code) {
  const key = normText(code);
  return key ? (await loadDepartments()).find((d) => normText(d.code) === key) || null : null;
}

export const inDepartment = (account, dept) => normText(account.dept) === normText(dept.name);
