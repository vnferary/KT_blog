// Lưu bài viết và ảnh trên Lark Base riêng cho blog (không phải Base nhân sự).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, PRIMARY_BOT, botByKey } from '../config.js';
import { larkApi, listAllBaseRecords, uploadBaseImage, downloadBaseMedia } from '../lark.js';
import { httpError } from '../utils/errors.js';

export const POSTS_BASE_FILE = path.join(DATA_DIR, 'posts-base.json');
export const F = {
  title: 'Tiêu đề', id: 'Mã bài', slug: 'Đường dẫn', excerpt: 'Tóm tắt', content: 'Nội dung',
  category: 'Chuyên mục', status: 'Trạng thái', pinned: 'Ghim', images: 'Ảnh', coverUrl: 'Ảnh bìa',
  authorName: 'Tác giả', authorDept: 'Phòng ban', authorCompany: 'Công ty', authorId: 'Mã tác giả',
  createdAt: 'Ngày tạo', updatedAt: 'Ngày cập nhật', publishedAt: 'Ngày xuất bản',
};
export const STATUS = { draft: 'Bản nháp', published: 'Đã xuất bản' };
const CACHE_MS = 30_000;
const MEDIA_CACHE_MAX = 60 * 1024 * 1024;

let override = null;
let fileConfig;
export function setPostsBaseForTest(cfg) { override = cfg; resetCache(); }

export function postsBaseConfig() {
  if (override) return override.baseToken ? override : null;
  const baseToken = String(process.env.POSTS_BASE_TOKEN || '').trim();
  const tableId = String(process.env.TABLE_POSTS || '').trim();
  if (baseToken && tableId) return { baseToken, tableId, bot: String(process.env.POSTS_BOT || '').trim() };
  if (fileConfig === undefined) {
    try { fileConfig = JSON.parse(fs.readFileSync(POSTS_BASE_FILE, 'utf8')); } catch { fileConfig = null; }
  }
  return fileConfig;
}

// Bot ghi bài có thể khác bot đọc Base nhân sự (để bot nhân sự chỉ cần quyền đọc).
const postsBot = () => botByKey(postsBaseConfig()?.bot) || PRIMARY_BOT;

// Giữ nguyên khoảng trắng / xuống dòng khi Lark trả văn bản thành nhiều đoạn.
const raw = (v) => (v == null ? '' : Array.isArray(v) ? v.map(raw).join('') : typeof v === 'object' ? String(v.text ?? v.name ?? '') : String(v));
const iso = (v) => (v ? new Date(Number(v)).toISOString() : null);
const ms = (v) => (v ? new Date(v).getTime() : null);

export const mediaTokens = (post) => {
  const found = `${post.coverUrl || ''}\n${post.content || ''}`.matchAll(/(?:^|[\s("'])\/media\/([A-Za-z0-9]{10,64})(?![A-Za-z0-9])/g);
  return [...new Set([...found].map((m) => m[1]))];
};

export function toFields(p) {
  return {
    [F.title]: p.title, [F.id]: p.id, [F.slug]: p.slug, [F.excerpt]: p.excerpt, [F.content]: p.content,
    [F.category]: p.category, [F.status]: STATUS[p.status], [F.pinned]: Boolean(p.pinned),
    [F.images]: mediaTokens(p).map((file_token) => ({ file_token })), [F.coverUrl]: p.coverUrl || '',
    [F.authorName]: p.authorName, [F.authorDept]: p.authorDept, [F.authorCompany]: p.authorCompany, [F.authorId]: p.authorId,
    [F.createdAt]: ms(p.createdAt), [F.updatedAt]: ms(p.updatedAt), [F.publishedAt]: ms(p.publishedAt),
  };
}

function fromRecord(rec) {
  const f = rec.fields || {};
  const createdAt = iso(f[F.createdAt]) || new Date(0).toISOString();
  return {
    recordId: rec.record_id,
    id: raw(f[F.id]), slug: raw(f[F.slug]), title: raw(f[F.title]), excerpt: raw(f[F.excerpt]), content: raw(f[F.content]),
    category: raw(f[F.category]), status: raw(f[F.status]) === STATUS.published ? 'published' : 'draft', pinned: f[F.pinned] === true,
    coverUrl: raw(f[F.coverUrl]), imageTokens: (f[F.images] || []).map((x) => x.file_token).filter(Boolean),
    authorName: raw(f[F.authorName]), authorDept: raw(f[F.authorDept]), authorCompany: raw(f[F.authorCompany]), authorId: raw(f[F.authorId]),
    createdAt, updatedAt: iso(f[F.updatedAt]) || createdAt, publishedAt: iso(f[F.publishedAt]),
  };
}

let cache = { posts: [], at: 0 };
const recentUploads = new Map(); // token → thời điểm tải lên, cho phép xem trước khi bài chưa lưu
const mediaCache = new Map();
let mediaBytes = 0;
function resetCache() { cache = { posts: [], at: 0 }; recentUploads.clear(); mediaCache.clear(); mediaBytes = 0; }

const recordsPath = (c) => `/bitable/v1/apps/${encodeURIComponent(c.baseToken)}/tables/${encodeURIComponent(c.tableId)}/records`;

export async function load() {
  if (cache.at && Date.now() - cache.at < CACHE_MS) return cache.posts;
  const c = postsBaseConfig();
  const records = await listAllBaseRecords(Object.values(F), c.baseToken, c.tableId, 'open_id', postsBot());
  // Bỏ qua dòng trống / dòng nhập tay chưa đủ dữ liệu
  cache = { posts: records.map(fromRecord).filter((p) => p.id && p.slug && p.title), at: Date.now() };
  return cache.posts;
}

function checkImages(post, allowed = []) {
  const bad = mediaTokens(post).some((t) => !recentUploads.has(t) && !allowed.includes(t));
  if (bad) throw httpError('Bài có ảnh không thuộc bài viết này. Vui lòng tải ảnh lên lại.', 400);
}

export async function insert(post) {
  checkImages(post);
  await larkApi('POST', recordsPath(postsBaseConfig()), { fields: toFields(post) }, postsBot());
  cache.at = 0;
}

export async function update(post, prev) {
  checkImages(post, prev.imageTokens);
  await larkApi('PUT', `${recordsPath(postsBaseConfig())}/${encodeURIComponent(prev.recordId)}`, { fields: toFields(post) }, postsBot());
  cache.at = 0;
}

export async function remove(post) {
  await larkApi('DELETE', `${recordsPath(postsBaseConfig())}/${encodeURIComponent(post.recordId)}`, undefined, postsBot());
  cache.at = 0;
}

export async function saveImage(buf, filename) {
  const token = await uploadBaseImage(postsBaseConfig().baseToken, buf, filename, postsBot());
  const now = Date.now();
  for (const [t, at] of recentUploads) if (now - at > 86_400_000) recentUploads.delete(t);
  recentUploads.set(token, now);
  return `/media/${token}`;
}

// Chỉ trả ảnh thuộc bài viết: tránh dùng bot để tải tệp khác (vd. ảnh CCCD trong Base nhân sự).
export async function readImage(token, isAdmin) {
  const visible = (isAdmin && recentUploads.has(token)) ||
    (await load()).some((p) => (isAdmin || p.status === 'published') && p.imageTokens.includes(token));
  if (!visible) return null;
  if (mediaCache.has(token)) return mediaCache.get(token);
  const buf = await downloadBaseMedia(token, postsBot());
  if (buf.length <= MEDIA_CACHE_MAX) {
    mediaCache.set(token, buf);
    mediaBytes += buf.length;
    for (const [k, v] of mediaCache) {
      if (mediaBytes <= MEDIA_CACHE_MAX) break;
      mediaCache.delete(k);
      mediaBytes -= v.length;
    }
  }
  return buf;
}
