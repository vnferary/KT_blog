// Gọi API Lark:
// - Đọc bảng phân quyền Lark Base bằng tenant_access_token của bot chính (KT Group).
// - Cả 4 bot (KT Group, KT Group 1, 2, 3) đều dùng OAuth để xác thực người đăng nhập.
import { LARK_API_BASE, PRIMARY_BOT, BASE_TOKEN, TABLE_ACCOUNTS } from './config.js';
import { httpError } from './utils/errors.js';

async function larkFetch(token, method, pathOrUrl, body) {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${LARK_API_BASE}${pathOrUrl}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || (json.code && json.code !== 0)) {
    const err = new Error(json.msg || `Lark API lỗi ${res.status}`);
    err.status = res.status;
    err.code = json.code;
    throw err;
  }
  return json.data ?? json;
}

const tenantTokens = new Map(); // bot.key → { token, exp }

export function resetTenantTokenCache() {
  tenantTokens.clear();
}

export async function getTenantToken(bot = PRIMARY_BOT) {
  if (!bot?.id || !bot?.secret) {
    throw httpError(`Bot ${bot?.label || ''} chưa được điền App ID / App Secret trong .env.`, 503);
  }
  const cached = tenantTokens.get(bot.key);
  if (cached && cached.exp > Date.now()) return cached.token;
  const res = await fetch(`${LARK_API_BASE}/auth/v3/tenant_access_token/internal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ app_id: bot.id, app_secret: bot.secret }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.tenant_access_token) {
    throw httpError(json.msg || `Không lấy được tenant token từ bot ${bot.label}.`, 502);
  }
  const ttlMs = Math.max(60, (Number(json.expire) || 7200) - 120) * 1000;
  tenantTokens.set(bot.key, { token: json.tenant_access_token, exp: Date.now() + ttlMs });
  return json.tenant_access_token;
}

export async function listBaseFields(baseToken = BASE_TOKEN, tableId = TABLE_ACCOUNTS) {
  const token = await getTenantToken(PRIMARY_BOT);
  const data = await larkFetch(token, 'GET', `/bitable/v1/apps/${encodeURIComponent(baseToken)}/tables/${encodeURIComponent(tableId)}/fields?page_size=200`);
  return data.items || [];
}

// Bắt buộc truyền danh sách cột: bảng nhân sự có CCCD, số tài khoản, địa chỉ... không được tải về.
export async function listAllBaseRecords(fieldNames, baseToken = BASE_TOKEN, tableId = TABLE_ACCOUNTS, userIdType = 'open_id', bot = PRIMARY_BOT) {
  if (!Array.isArray(fieldNames) || fieldNames.length === 0) {
    throw httpError('Phải chỉ định cột cần đọc từ Lark Base.', 500);
  }
  const fieldQuery = `&field_names=${encodeURIComponent(JSON.stringify(fieldNames))}`;
  const token = await getTenantToken(bot);
  const items = [];
  let pageToken = '';
  do {
    const q = `page_size=500&user_id_type=${encodeURIComponent(userIdType)}${fieldQuery}${pageToken ? `&page_token=${encodeURIComponent(pageToken)}` : ''}`;
    const data = await larkFetch(token, 'GET', `/bitable/v1/apps/${encodeURIComponent(baseToken)}/tables/${encodeURIComponent(tableId)}/records?${q}`);
    items.push(...(data.items || []));
    pageToken = data.has_more ? data.page_token : '';
  } while (pageToken);
  return items;
}

export async function larkApi(method, apiPath, body, bot = PRIMARY_BOT) {
  return larkFetch(await getTenantToken(bot), method, apiPath, body);
}

export async function uploadBaseImage(baseToken, buf, filename, bot = PRIMARY_BOT) {
  const form = new FormData();
  form.set('file_name', filename);
  form.set('parent_type', 'bitable_image');
  form.set('parent_node', baseToken);
  form.set('size', String(buf.length));
  form.set('file', new Blob([buf]), filename);
  const res = await fetch(`${LARK_API_BASE}/drive/v1/medias/upload_all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getTenantToken(bot)}` },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.code || !json.data?.file_token) {
    throw httpError(`Không tải được ảnh lên Lark Base: ${json.msg || res.status}`, 502);
  }
  return json.data.file_token;
}

export async function downloadBaseMedia(fileToken, bot = PRIMARY_BOT) {
  const res = await fetch(`${LARK_API_BASE}/drive/v1/medias/${encodeURIComponent(fileToken)}/download`, {
    headers: { Authorization: `Bearer ${await getTenantToken(bot)}` },
  });
  if (!res.ok || (res.headers.get('content-type') || '').includes('application/json')) {
    throw httpError('Không tải được ảnh từ Lark Base.', 502);
  }
  return Buffer.from(await res.arrayBuffer());
}

export async function exchangeOAuthCode(bot, code, redirectUri) {
  const res = await fetch(`${LARK_API_BASE}/authen/v2/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: bot.id,
      client_secret: bot.secret,
      code,
      redirect_uri: redirectUri,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw httpError(json.error_description || json.msg || 'Không đổi được mã đăng nhập Lark.', 502);
  }
  return json;
}

export async function fetchLarkUserInfo(userAccessToken) {
  return larkFetch(userAccessToken, 'GET', '/authen/v1/user_info');
}
