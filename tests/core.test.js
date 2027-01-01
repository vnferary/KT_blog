import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

// Set dev preview flag before importing app config
process.env.ALLOW_DEV_LOGIN = 'true';
process.env.PORT = '0';
// Giá trị giả: test không gọi Lark thật
process.env.LARK_KT_GROUP_APP_ID = 'cli_test';
process.env.LARK_KT_GROUP_APP_SECRET = 'test';
process.env.BASE_TOKEN = 'base_test';
process.env.TABLE_ACCOUNTS = 'tbl_test';
for (const n of [1, 2]) {
  process.env[`LARK_KT_GROUP_${n}_APP_ID`] = `cli_test_${n}`;
  process.env[`LARK_KT_GROUP_${n}_APP_SECRET`] = 'test';
}

const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kt-blog-test-'));
const tmpPostsFile = path.join(tmpDir, 'posts.json');

const { BOTS } = await import('../src/config.js');
const { resolveRole, isStatusActive, normalizeAccountRecord, matchAccount, loadAccounts } = await import('../src/services/accounts.js');
const { renderMarkdown } = await import('../src/utils/markdown.js');
const { setPostsFileForTest, queryPosts, createPost, updatePost, deletePost } = await import('../src/services/posts.js');
const { createApp } = await import('../src/app.js');

setPostsFileForTest(tmpPostsFile);
const { setPostsBaseForTest } = await import('../src/services/posts-base.js');
setPostsBaseForTest({}); // mặc định test dùng kho JSON

test('Cấu hình đủ 4 bot Lark (KT Group + KT Group 1, 2, 3)', () => {
  assert.equal(BOTS.length, 4);
  assert.deepEqual(
    BOTS.map((b) => b.label),
    ['KT Group', 'KT Group 1', 'KT Group 2', 'KT Group 3']
  );
  assert.equal(BOTS[0].primary, true);
  assert.equal(BOTS[1].primary, false);
  assert.equal(BOTS[2].primary, false);
  assert.equal(BOTS[3].primary, false);
});

test('Chuẩn hóa trạng thái và phân quyền Admin / User từ Lark Base', () => {
  assert.equal(isStatusActive('Đang làm việc'), true);
  assert.equal(isStatusActive('Active'), true);
  assert.equal(isStatusActive('Đã nghỉ việc'), false);
  assert.equal(isStatusActive(''), false);

  assert.equal(resolveRole('Admin'), 'admin');
  assert.equal(resolveRole('Quản trị viên'), 'admin');
  assert.equal(resolveRole('User'), 'user');
  assert.equal(resolveRole('Nhân viên'), 'user');
  assert.equal(resolveRole('khách'), null);
  assert.equal(resolveRole(''), null);
});

test('Khớp tài khoản chính xác cho bot chính (open_id) và bot phụ (union_id / email / Open ID riêng)', () => {
  const rows = [
    normalizeAccountRecord({
      record_id: 'rec1',
      fields: {
        'Tài khoản Lark': [{ id: 'ou_main_1', union_id: 'on_shared_1', name: 'Nguyễn Văn A', email: 'a@kt.vn' }],
        'Trạng thái tài khoản': 'Đang làm việc',
        'Role_Blog': 'Admin',
        'Công ty': 'KT Group',
      },
    }),
    normalizeAccountRecord({
      record_id: 'rec2',
      fields: {
        'Tài khoản Lark': [{ id: 'ou_main_2', name: 'Trần Thị B' }],
        'Open ID KT Group 2': 'ou_sub2_b',
        'Trạng thái tài khoản': 'Hoạt động',
        'Role_Blog': 'User',
        'Công ty': 'KT Group 2',
      },
    }),
  ];

  // KT Group primary by open_id
  const hitPrimary = matchAccount(rows, BOTS[0], { open_id: 'ou_main_1' });
  assert.equal(hitPrimary?.recordId, 'rec1');
  assert.equal(hitPrimary?.role, 'admin');

  // KT Group 1 cross-match by union_id
  const hitSub1 = matchAccount(rows, BOTS[1], { open_id: 'ou_other_app', union_id: 'on_shared_1' });
  assert.equal(hitSub1?.recordId, 'rec1');

  // KT Group 2 match by explicit "Open ID KT Group 2"
  const hitSub2 = matchAccount(rows, BOTS[2], { open_id: 'ou_sub2_b' });
  assert.equal(hitSub2?.recordId, 'rec2');
  assert.equal(hitSub2?.role, 'user');

  // Unknown user rejected
  assert.equal(matchAccount(rows, BOTS[3], { open_id: 'ou_unknown', email: 'nobody@kt.vn' }), null);
});

test('Markdown renderer chặn XSS và liên kết javascript:', () => {
  const html = renderMarkdown('# Tiêu đề\n\n<script>alert(1)</script>\n\n[Xấu](javascript:alert(1))\n\n[Tốt](https://example.com)');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('href="https://example.com/"'));
});

test('CRUD bài viết & lọc nháp theo quyền', async () => {
  const created = await createPost(
    { title: 'Bài thử nháp', content: 'Nội dung test', category: 'Tin công ty', status: 'draft' },
    { name: 'Admin Test', openId: 'ou_1', company: 'KT Group' }
  );
  const forUser = await queryPosts({ includeDrafts: false });
  const forAdmin = await queryPosts({ includeDrafts: true });
  assert.ok(!forUser.some((p) => p.id === created.id));
  assert.ok(forAdmin.some((p) => p.id === created.id));

  const pub = await updatePost(created.id, { status: 'published' });
  assert.equal(pub.status, 'published');
  assert.ok((await queryPosts({ includeDrafts: false })).some((p) => p.id === created.id));

  await deletePost(created.id);
  assert.ok(!(await queryPosts({ includeDrafts: true })).some((p) => p.id === created.id));
});

test('Phân quyền HTTP API: chưa đăng nhập (401), User chỉ xem (403 khi đăng/sửa/xóa), Admin toàn quyền', async () => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Unauthenticated -> 401
    let r = await fetch(`${base}/api/posts`);
    assert.equal(r.status, 401);

    // 2. Login as User
    r = await fetch(`${base}/auth/dev-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'role=user',
      redirect: 'manual',
    });
    const userCookie = r.headers.get('set-cookie').split(';')[0];

    // User can read published posts only (no drafts)
    r = await fetch(`${base}/api/posts`, { headers: { Cookie: userCookie } });
    assert.equal(r.status, 200);
    const userList = await r.json();
    assert.ok(userList.posts.every((p) => p.status === 'published'));

    // User CANNOT see draft directly
    r = await fetch(`${base}/api/posts/ban-nhap-mau`, { headers: { Cookie: userCookie } });
    assert.equal(r.status, 404);

    // User CANNOT create post or view admin accounts summary
    r = await fetch(`${base}/api/posts`, {
      method: 'POST',
      headers: { Cookie: userCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Hack', content: 'No' }),
    });
    assert.equal(r.status, 403);

    r = await fetch(`${base}/api/admin/accounts-summary`, { headers: { Cookie: userCookie } });
    assert.equal(r.status, 403);

    // 3. Login as Admin
    r = await fetch(`${base}/auth/dev-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'role=admin',
      redirect: 'manual',
    });
    const adminCookie = r.headers.get('set-cookie').split(';')[0];

    // Admin sees drafts
    r = await fetch(`${base}/api/posts`, { headers: { Cookie: adminCookie } });
    assert.equal(r.status, 200);
    const adminList = await r.json();
    assert.ok(adminList.posts.some((p) => p.status === 'draft'));

    // Admin creates, updates, deletes a post
    r = await fetch(`${base}/api/posts`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Thông báo mới', content: '**Xin chào** KT Group', category: 'Tin công ty', status: 'published' }),
    });
    assert.equal(r.status, 201);
    const { post } = await r.json();

    r = await fetch(`${base}/api/posts/${post.id}`, {
      method: 'PUT',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: true }),
    });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).post.pinned, true);

    r = await fetch(`${base}/api/posts/${post.id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(r.status, 200);

    // 4. Verify SSR pages render cleanly (login, feed, article, admin, user blocked from /admin)
    r = await fetch(`${base}/`, { headers: { Cookie: adminCookie } });
    assert.equal(r.status, 200);
    assert.ok((await r.text()).includes('Bản tin nội bộ'));

    r = await fetch(`${base}/bai-viet/chao-mung-den-voi-blog-noi-bo-kt-group`, { headers: { Cookie: userCookie } });
    assert.equal(r.status, 200);

    r = await fetch(`${base}/admin`, { headers: { Cookie: userCookie } });
    assert.equal(r.status, 403);

    r = await fetch(`${base}/admin`, { headers: { Cookie: adminCookie } });
    assert.equal(r.status, 200);
    assert.ok((await r.text()).includes('Đăng bài mới'));
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Chỉ yêu cầu cột được phép từ Lark Base, không tải dữ liệu nhạy cảm; thiếu cột Role thì báo lỗi', async () => {
  const realFetch = globalThis.fetch;
  let columns = ['Tài khoản Lark', 'Trạng thái tài khoản', 'Role_Blog', 'Role CRM', 'Họ và tên', 'Phòng ban', 'Số CMT', 'STK', 'Địa chỉ', 'Email cá nhân'];
  let requested = null;
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    let data = {};
    if (u.pathname.endsWith('/fields')) data = { items: columns.map((field_name) => ({ field_name })) };
    if (u.pathname.endsWith('/records')) {
      requested = JSON.parse(u.searchParams.get('field_names'));
      data = { items: [], has_more: false };
    }
    return new Response(JSON.stringify({ code: 0, tenant_access_token: 't', expire: 7200, data }));
  };
  try {
    await loadAccounts({ force: true });
    assert.deepEqual(requested, ['Tài khoản Lark', 'Trạng thái tài khoản', 'Role_Blog', 'Họ và tên', 'Phòng ban', 'Email cá nhân']);

    requested = null;
    columns = columns.filter((c) => c !== 'Role_Blog');
    await assert.rejects(loadAccounts({ force: true }), /Role_Blog/);
    assert.equal(requested, null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Chọn phòng ban → đúng bot Lark; chỉ nhận nhân sự thuộc phòng đó', async () => {
  const realFetch = globalThis.fetch;
  const dept = (code, name, lark, status = 'Đang hoạt động') => ({ fields: { 'Mã phòng ban': code, 'Tên phòng ban': name, Lark: lark, 'Trạng thái phòng ban': status } });
  const person = (name, d, email, role) => ({ fields: { 'Tài khoản Lark': [{ id: 'ou_x_' + email, name }], 'Trạng thái tài khoản': 'Đang hoạt động', Role_Blog: role, 'Họ và tên': name, 'Phòng ban': d, 'Email cá nhân': email } });
  let loginEmail = '';
  let exchangedWith = '';
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.hostname === '127.0.0.1') return realFetch(url, init);
    let data = {};
    let extra = {};
    if (u.pathname.endsWith('/fields')) data = { items: ['Tài khoản Lark', 'Trạng thái tài khoản', 'Role_Blog', 'Họ và tên', 'Phòng ban', 'Email cá nhân'].map((field_name) => ({ field_name })) };
    else if (u.pathname.includes('tblW7WEpfpjtQirN')) data = { items: [dept('bod', 'Ban giám đốc', 'KT Group 1'), dept('hcns', 'Hành Chính Nhân Sự', 'KT Group 2'), dept('demo', 'Phòng Demo', 'KT Group 3'), dept('cu', 'Phòng cũ', 'KT Group 1', 'Ngừng hoạt động')] };
    else if (u.pathname.endsWith('/records')) data = { items: [person('A', 'Hành Chính Nhân Sự', 'a@x.vn', 'Admin'), person('B', 'Ban giám đốc', 'b@x.vn', 'User')] };
    else if (u.pathname.endsWith('/oauth/token')) { exchangedWith = JSON.parse(init.body).client_id; extra = { access_token: 'u', expires_in: 7200 }; }
    else if (u.pathname.endsWith('/user_info')) data = { open_id: 'ou_sub', email: loginEmail };
    return new Response(JSON.stringify({ code: 0, tenant_access_token: 't', expire: 7200, data, ...extra }));
  };
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (p, cookie = '') => fetch(base + p, { redirect: 'manual', headers: { Cookie: cookie } });
  const signIn = async (code, email) => {
    loginEmail = email;
    const start = await get('/auth/login?dept=' + code);
    const cookie = start.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    return get(`/auth/callback?code=c&state=${state}`, cookie);
  };
  try {
    const { loadAccounts: reload } = await import('../src/services/accounts.js');
    await reload({ force: true });

    const html = await (await get('/login')).text();
    assert.ok(html.includes('dept=bod') && html.includes('dept=hcns'));
    assert.ok(!html.includes('dept=demo')); // KT Group 3 chưa có App ID
    assert.ok(!html.includes('Phòng cũ') && !html.includes('cli_test'));

    const to = new URL((await get('/auth/login?dept=hcns')).headers.get('location'));
    assert.equal(to.searchParams.get('client_id'), 'cli_test_2');
    assert.equal(to.searchParams.get('scope'), 'contact:user.email:readonly');
    assert.equal(new URL((await get('/auth/login?dept=bod')).headers.get('location')).searchParams.get('client_id'), 'cli_test_1');
    assert.equal((await get('/auth/login?dept=khong-co')).status, 404);
    assert.equal((await get('/auth/login?dept=cu')).status, 404);
    assert.equal((await get('/auth/login?bot=kt-group-2')).headers.get('location'), '/login');

    const ok = await signIn('hcns', 'a@x.vn');
    assert.equal(ok.status, 302);
    assert.equal(exchangedWith, 'cli_test_2');
    assert.ok(ok.headers.getSetCookie().some((c) => c.startsWith('kt_blog_sid=')));

    const wrong = await signIn('bod', 'a@x.vn'); // người HCNS chọn Ban giám đốc
    assert.equal(wrong.status, 403);
    assert.ok(!wrong.headers.getSetCookie().some((c) => c.startsWith('kt_blog_sid=')));
  } finally {
    server.close();
    globalThis.fetch = realFetch;
  }
});

test('Bài viết và ảnh lưu trên Lark Base; ảnh bản nháp và tệp ngoài blog không lộ cho User', async () => {
  const realFetch = globalThis.fetch;
  const rows = new Map();
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  let uploads = 0;
  let upForm = null;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === '127.0.0.1') return realFetch(url, init);
    let data = {};
    const rec = u.pathname.match(/\/records(?:\/(.+))?$/);
    if (u.pathname.endsWith('/upload_all')) { upForm = init.body; data = { file_token: 'imgtoken000' + ++uploads }; }
    else if (u.pathname.endsWith('/download')) return new Response(png, { headers: { 'content-type': 'image/png' } });
    else if (rec && init.method === 'GET') data = { items: [...rows].map(([record_id, fields]) => ({ record_id, fields })) };
    else if (rec && init.method === 'DELETE') rows.delete(rec[1]);
    else if (rec) rows.set(rec[1] || 'rec' + (rows.size + 1), JSON.parse(init.body).fields);
    return new Response(JSON.stringify({ code: 0, tenant_access_token: 't', expire: 7200, data }));
  };
  setPostsBaseForTest({ baseToken: 'postsbase', tableId: 'tblposts' });
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (role) => (await fetch(base + '/auth/dev-login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'role=' + role, redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
  const call = (cookie, method, p, body) => fetch(base + p, { method, redirect: 'manual', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  try {
    const admin = await login('admin');
    const user = await login('user');
    const dataUrl = 'data:image/png;base64,' + png.toString('base64');
    assert.equal((await call(user, 'POST', '/api/upload', { dataUrl })).status, 403);
    const cover = (await (await call(admin, 'POST', '/api/upload', { dataUrl })).json()).url;
    const inline = (await (await call(admin, 'POST', '/api/upload', { dataUrl })).json()).url;
    assert.equal(upForm.get('parent_node'), 'postsbase');

    const content = 'Dòng 1\n\n![ảnh](' + inline + ')\n';
    let r = await call(admin, 'POST', '/api/posts', { title: 'Có ảnh', content, coverUrl: cover, status: 'draft' });
    assert.equal(r.status, 201);
    const { post } = await r.json();
    assert.deepEqual(rows.get('rec1')['Ảnh'], [{ file_token: 'imgtoken0001' }, { file_token: 'imgtoken0002' }]);
    assert.equal(rows.get('rec1')['Trạng thái'], 'Bản nháp');

    assert.equal((await call(user, 'GET', cover)).status, 404); // bản nháp
    r = await call(admin, 'GET', cover);
    assert.equal(r.headers.get('content-type'), 'image/png');

    assert.equal((await call(admin, 'PUT', '/api/posts/' + post.id, { status: 'published' })).status, 200);
    assert.equal((await call(user, 'GET', cover)).status, 200);
    assert.equal((await call(user, 'GET', inline)).status, 200);
    assert.equal((await call('', 'GET', cover)).status, 302);
    assert.equal((await call(admin, 'GET', '/media/tokenCCCD12345')).status, 404);
    assert.equal((await call(admin, 'PUT', '/api/posts/' + post.id, { coverUrl: '/media/tokenCCCD12345' })).status, 400);

    assert.equal((await call(admin, 'DELETE', '/api/posts/' + post.id)).status, 200);
    assert.equal(rows.size, 0);
  } finally {
    server.close();
    setPostsBaseForTest({});
    globalThis.fetch = realFetch;
  }
});
