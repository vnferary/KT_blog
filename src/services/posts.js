// Bài viết và ảnh lưu trên Lark Base khi đã nối (posts-base.js); nếu chưa nối thì lưu tạm trong data/.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, UPLOAD_DIR, CATEGORIES } from '../config.js';
import { httpError } from '../utils/errors.js';
import { safeUrl } from '../utils/markdown.js';
import * as larkStore from './posts-base.js';

const POSTS_FILE = path.join(DATA_DIR, 'posts.json');

const SEED_POSTS = [
  {
    id: 'welcome-kt-group',
    slug: 'chao-mung-den-voi-blog-noi-bo-kt-group',
    title: 'Chào mừng đến với Blog Truyền thông nội bộ KT Group',
    excerpt: 'Không gian cập nhật tin tức công ty, thông báo HCNS, câu chuyện văn hóa và vinh danh thành viên trên toàn hệ thống KT Group.',
    content: `## Không gian kết nối toàn hệ thống KT Group

Blog Truyền thông nội bộ là nơi tập trung toàn bộ thông tin chính thức dành cho thành viên thuộc **KT Group**, **KT Group 1**, **KT Group 2** và **KT Group 3**.

### Những nội dung bạn sẽ tìm thấy tại đây
- **Tin công ty**: Cập nhật định hướng, cột mốc dự án và hoạt động nổi bật.
- **Văn hóa & Sự kiện**: Ảnh, recap teambuilding, sinh nhật tháng và các hoạt động gắn kết.
- **Chính sách HCNS**: Thông báo nghỉ lễ, chế độ phúc lợi và hướng dẫn quy trình nội bộ.
- **Vinh danh**: Ghi nhận cá nhân và tập thể có đóng góp xuất sắc.

### Quyền truy cập
- Tài khoản được cấp quyền **User** có thể đọc toàn bộ bài viết đã xuất bản, tìm kiếm và lọc theo chuyên mục.
- Tài khoản được cấp quyền **Admin** có thể đăng bài mới, chỉnh sửa, lưu nháp, ghim bài nổi bật và quản lý chuyên mục.`,
    category: 'Tin công ty',
    coverUrl: '',
    status: 'published',
    pinned: true,
    authorName: 'Ban Truyền thông KT Group',
    authorDept: 'Truyền thông & HCNS',
    authorCompany: 'KT Group',
    authorId: 'seed',
    createdAt: '2027-01-01T02:00:00.000Z',
    updatedAt: '2027-01-01T02:00:00.000Z',
    publishedAt: '2027-01-01T02:00:00.000Z',
  },
  {
    id: 'huong-dan-dang-nhap',
    slug: 'huong-dan-truy-cap-bang-tai-khoan-lark',
    title: 'Hướng dẫn đăng nhập bằng tài khoản Lark công ty',
    excerpt: 'Chỉ cần chọn đúng đơn vị (KT Group, KT Group 1, 2 hoặc 3) và đăng nhập bằng Lark. Quyền Admin/User được đồng bộ tự động từ Lark Base.',
    content: `Để truy cập blog nội bộ, bạn chọn đúng nút đăng nhập tương ứng với công ty mình đang làm việc:

1. **KT Group** — nhân sự thuộc tenant chính.
2. **KT Group 1 / KT Group 2 / KT Group 3** — nhân sự thuộc các đơn vị thành viên.

> Nếu bạn gặp thông báo chưa có trong danh sách hoặc chưa đúng trạng thái hoạt động, vui lòng liên hệ bộ phận HCNS để kiểm tra cột **Tài khoản Lark**, **Trạng thái tài khoản** và **Role_Blog** trên bảng phân quyền Lark Base.

*(Đây là bài viết mẫu — Admin có thể chỉnh sửa hoặc xóa bất kỳ lúc nào.)*`,
    category: 'Chính sách HCNS',
    coverUrl: '',
    status: 'published',
    pinned: false,
    authorName: 'Phòng HCNS',
    authorDept: 'HCNS',
    authorCompany: 'KT Group',
    authorId: 'seed',
    createdAt: '2027-01-01T01:30:00.000Z',
    updatedAt: '2027-01-01T01:30:00.000Z',
    publishedAt: '2027-01-01T01:30:00.000Z',
  },
  {
    id: 'ban-nhap-mau',
    slug: 'ban-nhap-su-kien-noi-bo-quy-1',
    title: '[Bản nháp mẫu] Kế hoạch sự kiện nội bộ Quý 1',
    excerpt: 'Chỉ tài khoản Admin mới nhìn thấy bài viết ở trạng thái Bản nháp trước khi bấm Xuất bản.',
    content: `Đây là bài viết **bản nháp mẫu** dùng để minh họa phân quyền:

- **Admin**: nhìn thấy, chỉnh sửa và có thể chuyển sang *Đã xuất bản*.
- **User**: không nhìn thấy bài viết này cho đến khi được xuất bản.`,
    category: 'Văn hóa & Sự kiện',
    coverUrl: '',
    status: 'draft',
    pinned: false,
    authorName: 'Ban Truyền thông KT Group',
    authorDept: 'Truyền thông & HCNS',
    authorCompany: 'KT Group',
    authorId: 'seed',
    createdAt: '2027-01-01T01:00:00.000Z',
    updatedAt: '2027-01-01T01:00:00.000Z',
    publishedAt: null,
  },
];

let postsFileOverride = null;
export function setPostsFileForTest(filePath) {
  postsFileOverride = filePath;
}
const getPostsFile = () => postsFileOverride || POSTS_FILE;

export function slugify(text) {
  const base = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return base || 'bai-viet';
}

export function estimateReadMinutes(content) {
  const words = String(content || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

async function ensureStore() {
  const file = getPostsFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  try {
    await fs.access(file);
  } catch {
    await saveAllPosts(SEED_POSTS);
  }
}

export async function loadAllPosts() {
  if (larkStore.postsBaseConfig()) return larkStore.load();
  await ensureStore();
  const raw = await fs.readFile(getPostsFile(), 'utf8');
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

async function saveAllPosts(posts) {
  const file = getPostsFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(posts, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

function decorate(post) {
  const { recordId, imageTokens, ...rest } = post;
  return { ...rest, readMinutes: estimateReadMinutes(post.content) };
}

export async function queryPosts({ includeDrafts = false, category = '', q = '', status = '' } = {}) {
  const all = await loadAllPosts();
  const qNorm = String(q || '').trim().toLowerCase();
  const catNorm = String(category || '').trim();
  const statusNorm = String(status || '').trim();

  return all
    .filter((p) => (includeDrafts ? true : p.status === 'published'))
    .filter((p) => (statusNorm && includeDrafts ? p.status === statusNorm : true))
    .filter((p) => (!catNorm || catNorm === 'Tất cả' ? true : p.category === catNorm))
    .filter((p) => {
      if (!qNorm) return true;
      const hay = `${p.title} ${p.excerpt} ${p.content} ${p.category} ${p.authorName}`.toLowerCase();
      return hay.includes(qNorm);
    })
    .sort((a, b) => {
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
      const ta = new Date(a.publishedAt || a.updatedAt || a.createdAt).getTime();
      const tb = new Date(b.publishedAt || b.updatedAt || b.createdAt).getTime();
      return tb - ta;
    })
    .map(decorate);
}

export async function findPost(idOrSlug, { includeDrafts = false } = {}) {
  const key = String(idOrSlug || '').trim();
  if (!key) return null;
  const all = await loadAllPosts();
  const found = all.find((p) => p.id === key || p.slug === key);
  if (!found) return null;
  if (!includeDrafts && found.status !== 'published') return null;
  return decorate(found);
}

function sanitizeInput(body, existing = null) {
  const title = String(body.title ?? existing?.title ?? '').trim().slice(0, 180);
  const content = String(body.content ?? existing?.content ?? '').trim().slice(0, 80_000);
  let excerpt = String(body.excerpt ?? existing?.excerpt ?? '').trim().slice(0, 400);
  const category = CATEGORIES.includes(String(body.category || '').trim())
    ? String(body.category).trim()
    : existing?.category || CATEGORIES[0];
  const status = body.status === 'draft' || body.status === 'published'
    ? body.status
    : existing?.status || 'published';
  const pinned = typeof body.pinned === 'boolean' ? body.pinned : Boolean(existing?.pinned);
  const rawCover = body.coverUrl !== undefined ? body.coverUrl : existing?.coverUrl || '';
  const coverUrl = rawCover ? safeUrl(rawCover) : '';

  if (!title) throw httpError('Vui lòng nhập tiêu đề bài viết.', 400);
  if (!content) throw httpError('Vui lòng nhập nội dung bài viết.', 400);
  if (rawCover && !coverUrl) throw httpError('Đường dẫn ảnh bìa không hợp lệ (chỉ chấp nhận http/https hoặc ảnh tải lên).', 400);

  if (!excerpt) {
    excerpt = content
      .replace(/[#>*_`~\[\]()!]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
  }
  return { title, content, excerpt, category, status, pinned, coverUrl };
}

export async function createPost(body, author) {
  const clean = sanitizeInput(body);
  const all = await loadAllPosts();
  const id = crypto.randomUUID().slice(0, 8);
  const baseSlug = slugify(clean.title);
  let slug = baseSlug;
  let i = 2;
  while (all.some((p) => p.slug === slug)) slug = `${baseSlug}-${i++}`;

  const now = new Date().toISOString();
  const post = {
    id,
    slug,
    ...clean,
    authorName: author.name || 'Admin',
    authorDept: author.dept || '',
    authorCompany: author.company || author.botLabel || 'KT Group',
    authorId: author.openId || '',
    createdAt: now,
    updatedAt: now,
    publishedAt: clean.status === 'published' ? now : null,
  };
  if (larkStore.postsBaseConfig()) await larkStore.insert(post);
  else await saveAllPosts([...all, post]);
  return decorate(post);
}

export async function updatePost(id, body) {
  const all = await loadAllPosts();
  const idx = all.findIndex((p) => p.id === id || p.slug === id);
  if (idx < 0) throw httpError('Không tìm thấy bài viết.', 404);
  const prev = all[idx];
  const clean = sanitizeInput(body, prev);
  const now = new Date().toISOString();

  const updated = {
    ...prev,
    ...clean,
    updatedAt: now,
    publishedAt: clean.status === 'published' ? (prev.publishedAt || now) : null,
  };
  if (larkStore.postsBaseConfig()) await larkStore.update(updated, prev);
  else await saveAllPosts(all.with(idx, updated));
  return decorate(updated);
}

export async function deletePost(id) {
  const all = await loadAllPosts();
  const idx = all.findIndex((p) => p.id === id || p.slug === id);
  if (idx < 0) throw httpError('Không tìm thấy bài viết.', 404);
  const removed = all[idx];
  if (larkStore.postsBaseConfig()) await larkStore.remove(removed);
  else await saveAllPosts(all.toSpliced(idx, 1));
  return removed;
}

// Kiểm tra magic bytes khi tải ảnh bìa (PNG, JPEG, WebP, GIF), tối đa 5MB.
export function detectImageExt(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp';
  if (buf.length >= 6 && ['GIF87a', 'GIF89a'].includes(buf.subarray(0, 6).toString('ascii'))) return '.gif';
  return '';
}

export async function saveUploadedImage(dataUrl) {
  const match = String(dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw httpError('Định dạng ảnh không hợp lệ (chỉ hỗ trợ PNG, JPG, WebP, GIF).', 400);
  const buf = Buffer.from(match[2], 'base64');
  if (!buf.length || buf.length > 5 * 1024 * 1024) throw httpError('Ảnh phải nhỏ hơn 5 MB.', 400);
  const ext = detectImageExt(buf);
  if (!ext) throw httpError('Nội dung tệp không phải ảnh hợp lệ.', 400);

  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  if (larkStore.postsBaseConfig()) return larkStore.saveImage(buf, filename);
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, filename), buf);
  return `/uploads/${filename}`;
}
