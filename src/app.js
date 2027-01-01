import express from 'express';
import path from 'node:path';
import { ROOT_DIR, UPLOAD_DIR } from './config.js';
import authRoutes from './routes/auth.js';
import apiRoutes from './routes/api.js';
import pageRoutes from './routes/pages.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(ROOT_DIR, 'views'));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'"
    );
    next();
  });

  app.use(express.static(path.join(ROOT_DIR, 'public'), { maxAge: 0 }));
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
  app.use(express.json({ limit: '7mb' }));

  app.use('/auth', authRoutes);
  app.use('/api', apiRoutes);
  app.use('/', pageRoutes);

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Không tìm thấy endpoint.' });
    return res.status(404).render('error', {
      title: 'Không tìm thấy trang',
      message: 'Đường dẫn bạn truy cập không tồn tại.',
      code: '',
      user: null,
    });
  });

  app.use((err, req, res, _next) => {
    const status = Number(err.status) || 500;
    const message = status >= 500 ? (err.message || 'Lỗi máy chủ.') : err.message;
    if (req.path.startsWith('/api/')) return res.status(status).json({ error: message });
    return res.status(status).render('error', {
      title: 'Có lỗi xảy ra',
      message,
      code: '',
      user: null,
    });
  });

  return app;
}
