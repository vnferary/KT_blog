import { createEditor } from './editor.js';

const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  });
}

const form = document.getElementById('postForm');
const feedback = document.getElementById('formFeedback');
const contentEl = document.getElementById('content');
const previewPane = document.getElementById('previewPane');
const coverUrlEl = document.getElementById('coverUrl');
const coverFileEl = document.getElementById('coverFile');
const saveBtn = document.getElementById('saveBtn');

function showFeedback(msg, ok = true) {
  feedback.hidden = false;
  feedback.className = `feedback ${ok ? 'ok' : 'err'}`;
  feedback.textContent = msg;
}

// Tabs: Soạn thảo / Xem trước
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const mode = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
    if (mode === 'preview') {
      const res = await fetch('/api/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: contentEl.value }),
      });
      const json = await res.json().catch(() => ({}));
      previewPane.innerHTML = res.ok ? json.html || '<p class="muted">Chưa có nội dung.</p>' : '<p class="muted">Không tải được xem trước.</p>';
      document.getElementById('contentEditor').hidden = true;
      previewPane.hidden = false;
    } else {
      previewPane.hidden = true;
      document.getElementById('contentEditor').hidden = false;
    }
  });
});

// Tải ảnh lên (ảnh bìa và ảnh trong bài)
async function uploadImage(file) {
  if (file.size > 5 * 1024 * 1024) {
    showFeedback('Ảnh phải nhỏ hơn 5 MB.', false);
    return '';
  }
  saveBtn.disabled = true;
  try {
    showFeedback('Đang tải ảnh lên...', true);
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      showFeedback(json.error || 'Tải ảnh thất bại.', false);
      return '';
    }
    return json.url;
  } catch {
    showFeedback('Lỗi khi tải ảnh. Vui lòng thử lại.', false);
    return '';
  } finally {
    saveBtn.disabled = false;
  }
}

function onPick(input, handler) {
  input?.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) handler(file);
  });
}

const coverImg = document.getElementById('coverImg');
const coverEmpty = document.getElementById('coverEmpty');
const coverRemove = document.getElementById('coverRemove');
function renderCover() {
  const url = coverUrlEl.value.trim();
  coverEmpty.textContent = url ? 'Đang tải ảnh...' : 'Chưa có ảnh bìa';
  coverEmpty.hidden = false;
  coverImg.hidden = true;
  if (url) coverImg.src = url;
  else coverImg.removeAttribute('src');
  coverRemove.hidden = !url;
  document.getElementById('coverPickText').textContent = url ? 'Đổi ảnh bìa' : 'Tải ảnh bìa';
}
if (coverUrlEl) {
  coverImg.addEventListener('load', () => { coverImg.hidden = false; coverEmpty.hidden = true; });
  coverImg.addEventListener('error', () => { coverImg.hidden = true; coverEmpty.hidden = false; coverEmpty.textContent = 'Không hiển thị được ảnh từ link này'; });
  coverUrlEl.addEventListener('change', renderCover);
  coverRemove.addEventListener('click', () => { coverUrlEl.value = ''; renderCover(); });
  onPick(coverFileEl, async (file) => {
    const url = await uploadImage(file);
    if (!url) return;
    coverUrlEl.value = url;
    renderCover();
    showFeedback('Đã tải ảnh bìa. Bấm lưu để áp dụng.', true);
  });
  renderCover();
}

const editorEl = document.getElementById('contentEditor');
if (editorEl) {
  const addImage = async (file) => {
    const url = await uploadImage(file);
    if (!url) return;
    editor.insertImage(url, file.name.replace(/\.[^.]+$/, '').replace(/[\[\]()_*`~]/g, ' ').trim());
    showFeedback('Đã chèn ảnh vào nội dung.', true);
  };
  const editor = createEditor(editorEl, contentEl, addImage);
  onPick(document.getElementById('contentImage'), addImage);
}

// Submit create / update
if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = form.dataset.editId;
    const payload = {
      title: form.title.value.trim(),
      category: form.category.value,
      status: form.status.value,
      excerpt: form.excerpt.value.trim(),
      coverUrl: form.coverUrl.value.trim(),
      pinned: form.pinned.checked,
      content: form.content.value,
    };
    saveBtn.disabled = true;
    try {
      const url = editId ? `/api/posts/${encodeURIComponent(editId)}` : '/api/posts';
      const method = editId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback(json.error || 'Lưu bài thất bại.', false);
        return;
      }
      showFeedback(editId ? 'Đã lưu thay đổi. Đang chuyển trang...' : 'Đăng bài thành công! Đang mở bài viết...', true);
      setTimeout(() => {
        window.location.href = `/bai-viet/${encodeURIComponent(json.post.slug)}`;
      }, 450);
    } finally {
      saveBtn.disabled = false;
    }
  });
}

// Quick delete from side list
document.querySelectorAll('[data-delete-id]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const id = btn.dataset.deleteId;
    if (!window.confirm('Bạn chắc chắn muốn xóa bài viết này?')) return;
    const res = await fetch(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) window.location.reload();
    else alert((await res.json().catch(() => ({}))).error || 'Không thể xóa.');
  });
});

// Check Lark Base accounts summary (no secrets exposed)
const checkBaseBtn = document.getElementById('checkBaseBtn');
const baseSummaryEl = document.getElementById('baseSummary');

function addStatBox(grid, value, label) {
  const box = document.createElement('div');
  box.className = 'stat-box';
  const strong = document.createElement('strong');
  strong.textContent = String(value);
  const span = document.createElement('span');
  span.textContent = label;
  box.append(strong, span);
  grid.append(box);
}

async function loadBaseSummary(force = false) {
  if (!baseSummaryEl) return;
  baseSummaryEl.textContent = 'Đang kiểm tra kết nối Lark Base...';
  try {
    const res = await fetch(`/api/admin/accounts-summary${force ? '?refresh=1' : ''}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      baseSummaryEl.textContent = data.error || 'Không đọc được Lark Base.';
      return;
    }
    if (!data.configured) {
      baseSummaryEl.textContent = data.message || 'Chưa cấu hình Lark Base.';
      return;
    }
    baseSummaryEl.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'stat-grid';
    addStatBox(grid, data.total, 'Tổng dòng Base');
    addStatBox(grid, data.active, 'Đang hoạt động');
    addStatBox(grid, data.admins, 'Quyền Admin');
    addStatBox(grid, data.users, 'Quyền User');
    baseSummaryEl.append(grid);

    const ul = document.createElement('ul');
    ul.className = 'col-list';
    for (const c of data.requiredColumns || []) {
      const li = document.createElement('li');
      const status = c.found === true ? '✓ Có cột' : c.found === false ? '✗ Thiếu cột' : '? Chưa rõ';
      li.className = c.found === false ? 'txt-warn' : '';
      li.textContent = `${status}: "${c.expected}"`;
      ul.append(li);
    }
    baseSummaryEl.append(ul);

    if (data.invalidRole > 0) {
      const warn = document.createElement('p');
      warn.className = 'small txt-warn';
      warn.textContent = `Có ${data.invalidRole} tài khoản hoạt động nhưng cột Role chưa hợp lệ.`;
      baseSummaryEl.append(warn);
    }
  } catch {
    baseSummaryEl.textContent = 'Lỗi mạng khi kiểm tra Lark Base.';
  }
}

if (checkBaseBtn) {
  checkBaseBtn.addEventListener('click', () => loadBaseSummary(true));
}
if (baseSummaryEl?.dataset.ready === '1') {
  loadBaseSummary(false);
}
