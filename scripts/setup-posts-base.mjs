// Tạo bảng "Bài viết" trong một Base TRỐNG dành riêng cho blog, rồi chép các bài hiện có sang.
// Chạy: npm run setup:posts -- <link Base | --create="Tên Base"> [--bot=kt-group-1] [--migrate]
// --migrate: chuyển bài VÀ ảnh từ Base bài viết đang dùng sang Base mới (Base cũ giữ nguyên).
// --table=tblxxx: chạy tiếp vào bảng đã tạo dở, bỏ qua bài đã chép.
import fs from 'node:fs/promises';
import { BASE_TOKEN, CATEGORIES, PRIMARY_BOT, botByKey } from '../src/config.js';
import { larkApi, listAllBaseRecords, uploadBaseImage, downloadBaseMedia } from '../src/lark.js';
import { loadAllPosts } from '../src/services/posts.js';
import { F, STATUS, POSTS_BASE_FILE, postsBaseConfig, setPostsBaseForTest, toFields, mediaTokens } from '../src/services/posts-base.js';

const args = process.argv.slice(2);
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) || '';
const arg = args.find((a) => !a.startsWith('--')) || '';
const bot = opt('bot') ? botByKey(opt('bot')) : PRIMARY_BOT;
let baseToken = arg.match(/\/base\/([A-Za-z0-9]+)/)?.[1] || (/^[A-Za-z0-9]{15,}$/.test(arg) ? arg : '');
const stop = (m) => { console.error(m); process.exit(1); };
if (!bot?.configured) stop('Bot không hợp lệ hoặc chưa điền App ID / Secret.');
if (!baseToken && !opt('create')) stop('Thiếu link Base. Ví dụ: npm run setup:posts -- https://.../base/xxxx');
if (baseToken === BASE_TOKEN) stop('Đây là Base nhân sự. Hãy dùng một Base riêng cho bài viết.');
const source = postsBaseConfig();
const migrate = args.includes('--migrate');
if (source && !migrate) stop('Blog đã nối với một Base bài viết. Thêm --migrate nếu muốn chuyển sang Base mới.');
if (source?.baseToken === baseToken) stop('Base mới trùng với Base đang dùng.');
if (!source) setPostsBaseForTest({}); // đọc bài từ kho JSON cũ
const posts = await loadAllPosts(); // đọc trước, lỗi thì dừng khi chưa tạo gì

if (!baseToken) {
  const { app } = await larkApi('POST', '/bitable/v1/apps', { name: opt('create') }, bot);
  baseToken = app.app_token;
  console.log('Đã tạo Base:', app.url || baseToken);
}

const T = 1, SELECT = 3, DATE = 5, CHECK = 7, FILE = 17;
const types = { category: SELECT, status: SELECT, pinned: CHECK, images: FILE, createdAt: DATE, updatedAt: DATE, publishedAt: DATE };
const options = { category: CATEGORIES, status: Object.values(STATUS) };
const fields = Object.entries(F).map(([k, field_name]) => ({
  field_name,
  type: types[k] || T,
  ...(options[k] ? { property: { options: options[k].map((name) => ({ name })) } } : {}),
  ...(types[k] === DATE ? { property: { date_formatter: 'yyyy/MM/dd HH:mm' } } : {}),
}));
let tableId = opt('table');
if (!tableId) {
  ({ table_id: tableId } = await larkApi('POST', `/bitable/v1/apps/${baseToken}/tables`, { table: { name: 'Bài viết', default_view_name: 'Tất cả bài viết', fields } }, bot));
  console.log('Đã tạo bảng Bài viết:', tableId);
}
const existing = await listAllBaseRecords([F.id], baseToken, tableId, 'open_id', bot);
const done = new Set(existing.map((r) => [].concat(r.fields[F.id] ?? '').map((x) => x?.text ?? x).join('')));
const todo = posts.filter((p) => !done.has(p.id));

let images = 0;
for (const old of todo) {
  const p = { ...old };
  if (source) {
    const sourceBot = botByKey(source.bot) || PRIMARY_BOT;
    for (const token of mediaTokens(old)) {
      const copied = await uploadBaseImage(baseToken, await downloadBaseMedia(token, sourceBot), `${token}.img`, bot);
      p.coverUrl = p.coverUrl.replaceAll(`/media/${token}`, `/media/${copied}`);
      p.content = p.content.replaceAll(`/media/${token}`, `/media/${copied}`);
      images++;
    }
  }
  await larkApi('POST', `/bitable/v1/apps/${baseToken}/tables/${tableId}/records`, { fields: toFields(p) }, bot);
}
await fs.writeFile(POSTS_BASE_FILE, JSON.stringify({ baseToken, tableId, bot: bot.key }, null, 2));
console.log(`Đã chép ${todo.length} bài, ${images} ảnh (có sẵn ${posts.length - todo.length} bài). Khởi động lại web để dùng Base.`);
