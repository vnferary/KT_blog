import { PORT, PUBLIC_URL, BOTS, BASE_TOKEN, TABLE_ACCOUNTS, ALLOW_DEV_LOGIN } from './src/config.js';
import { createApp } from './src/app.js';

const app = createApp();
app.listen(PORT, () => {
  console.log(`KT Group Blog nội bộ chạy tại ${PUBLIC_URL} (cổng ${PORT})`);
  const ready = BOTS.filter((b) => b.configured).map((b) => b.label);
  const missing = BOTS.filter((b) => !b.configured).map((b) => b.label);
  console.log(`Bot đã cấu hình (${ready.length}/4): ${ready.join(', ') || '(chưa có)'}`);
  if (missing.length) console.log(`Bot chưa điền .env: ${missing.join(', ')}`);
  if (!BASE_TOKEN || !TABLE_ACCOUNTS) console.log('Lưu ý: chưa điền BASE_TOKEN hoặc TABLE_ACCOUNTS trong .env.');
  if (ALLOW_DEV_LOGIN) console.log('Cảnh báo: ALLOW_DEV_LOGIN=true đang bật (chỉ dùng xem thử cục bộ).');
});
