import express from 'express';
import { PRIMARY_BOT, BASE_READY, ALLOW_DEV_LOGIN, CATEGORIES } from '../config.js';
import { getSession, parseCookies, publicUser, requireAuthPage, requireAdminPage } from '../session.js';
import { loadDepartments } from '../services/departments.js';
import { queryPosts, findPost, detectImageExt } from '../services/posts.js';
import { postsBaseConfig, readImage } from '../services/posts-base.js';
import { renderMarkdown } from '../utils/markdown.js';

const router = express.Router();

const formatDateVi = (iso) => {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(new Date(iso));
  } catch {
    return '';
  }
};

router.get('/login', async (req, res) => {
  const sess = getSession(req);
  if (sess) return res.redirect('/');
  const nextRaw = String(req.query.next || '/');
  const next = /^\/[a-zA-Z0-9\-/_?=&%]{0,120}$/.test(nextRaw) && !nextRaw.startsWith('//') ? nextRaw : '/';
  const lastDept = parseCookies(req).kt_last_dept || '';
  let departments = [];
  let deptError = false;
  if (BASE_READY) {
    try {
      departments = (await loadDepartments()).map((d) => ({ code: d.code, name: d.name, larkName: d.larkName, ready: Boolean(d.bot?.configured) }));
    } catch (e) {
      console.error('Không đọc được bảng phòng ban:', e.message);
      deptError = true;
    }
  }
  res.render('login', {
    title: 'Đăng nhập — KT Group Blog nội bộ',
    departments,
    deptError,
    primaryReady: PRIMARY_BOT.configured,
    baseReady: BASE_READY,
    allowDevLogin: ALLOW_DEV_LOGIN,
    lastDept,
    next,
  });
});

router.get('/', requireAuthPage, async (req, res, next) => {
  try {
    const user = publicUser(req.user);
    const activeCat = String(req.query.category || 'Tất cả');
    const q = String(req.query.q || '');
    const posts = await queryPosts({ includeDrafts: user.isAdmin, category: activeCat, q });
    res.render('index', {
      title: 'KT Group — Blog Truyền thông nội bộ',
      user,
      categories: ['Tất cả', ...CATEGORIES],
      activeCat,
      q,
      posts,
      formatDateVi,
    });
  } catch (e) {
    next(e);
  }
});

router.get('/bai-viet/:slug', requireAuthPage, async (req, res, next) => {
  try {
    const user = publicUser(req.user);
    const post = await findPost(req.params.slug, { includeDrafts: user.isAdmin });
    if (!post) {
      return res.status(404).render('error', {
        title: 'Không tìm thấy bài viết',
        message: 'Bài viết không tồn tại hoặc đang ở trạng thái Bản nháp.',
        code: '',
        user,
      });
    }
    res.render('post', {
      title: `${post.title} — KT Group`,
      user,
      post,
      html: renderMarkdown(post.content),
      formatDateVi,
    });
  } catch (e) {
    next(e);
  }
});

// Ảnh trong bài viết: lấy từ Lark Base, chỉ dành cho người đã đăng nhập
const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
router.get('/media/:token', requireAuthPage, async (req, res, next) => {
  try {
    const buf = postsBaseConfig() ? await readImage(req.params.token, req.user.role === 'admin') : null;
    const type = buf && IMAGE_TYPES[detectImageExt(buf)];
    if (!type) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=3600').type(type).send(buf);
  } catch (e) {
    next(e);
  }
});

router.get('/admin', requireAdminPage, async (req, res, next) => {
  try {
    const user = publicUser(req.user);
    const posts = await queryPosts({ includeDrafts: true });
    const editId = String(req.query.edit || '');
    const editingPost = editId ? await findPost(editId, { includeDrafts: true }) : null;
    res.render('admin', {
      title: 'Quản trị & Đăng bài — KT Group',
      user,
      categories: CATEGORIES,
      posts,
      editingPost,
      baseReady: BASE_READY,
      formatDateVi,
    });
  } catch (e) {
    next(e);
  }
});

export default router;
