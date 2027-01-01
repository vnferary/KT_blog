import express from 'express';
import { CATEGORIES, BASE_READY } from '../config.js';
import { requireAuthApi, requireAdminApi, publicUser } from '../session.js';
import { queryPosts, findPost, createPost, updatePost, deletePost, saveUploadedImage } from '../services/posts.js';
import { loadAccounts, summarizeAccounts } from '../services/accounts.js';
import { renderMarkdown } from '../utils/markdown.js';

const router = express.Router();

router.get('/me', requireAuthApi, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.get('/categories', requireAuthApi, (_req, res) => {
  res.json({ categories: CATEGORIES });
});

// Danh sách bài: User CHỈ xem published; Admin xem cả draft + published
router.get('/posts', requireAuthApi, async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const posts = await queryPosts({
      includeDrafts: isAdmin,
      category: String(req.query.category || ''),
      q: String(req.query.q || ''),
      status: isAdmin ? String(req.query.status || '') : 'published',
    });
    res.json({ posts });
  } catch (e) {
    next(e);
  }
});

router.get('/posts/:idOrSlug', requireAuthApi, async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const post = await findPost(req.params.idOrSlug, { includeDrafts: isAdmin });
    if (!post) return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
    res.json({ post, html: renderMarkdown(post.content) });
  } catch (e) {
    next(e);
  }
});

// --- API chỉ dành cho ADMIN ---
router.post('/preview', requireAdminApi, (req, res) => {
  res.json({ html: renderMarkdown(String(req.body?.content || '')) });
});

router.post('/posts', requireAdminApi, async (req, res, next) => {
  try {
    const post = await createPost(req.body || {}, req.user);
    res.status(201).json({ post });
  } catch (e) {
    next(e);
  }
});

router.put('/posts/:id', requireAdminApi, async (req, res, next) => {
  try {
    const post = await updatePost(req.params.id, req.body || {});
    res.json({ post });
  } catch (e) {
    next(e);
  }
});

router.delete('/posts/:id', requireAdminApi, async (req, res, next) => {
  try {
    const removed = await deletePost(req.params.id);
    res.json({ ok: true, id: removed.id });
  } catch (e) {
    next(e);
  }
});

router.post('/upload', requireAdminApi, async (req, res, next) => {
  try {
    const url = await saveUploadedImage(req.body?.dataUrl);
    res.status(201).json({ url });
  } catch (e) {
    next(e);
  }
});

router.get('/admin/accounts-summary', requireAdminApi, async (req, res, next) => {
  try {
    if (!BASE_READY) {
      return res.json({
        configured: false,
        message: 'Chưa cấu hình đầy đủ bot KT Group, BASE_TOKEN hoặc TABLE_ACCOUNTS trong .env.',
      });
    }
    const force = req.query.refresh === '1';
    const data = await loadAccounts({ force });
    res.json({ configured: true, ...summarizeAccounts(data) });
  } catch (e) {
    next(e);
  }
});

export default router;
