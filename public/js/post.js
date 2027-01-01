const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  });
}

const card = document.querySelector('.article-card');
const postId = card?.dataset.postId;

const togglePinBtn = document.getElementById('togglePinBtn');
if (togglePinBtn && postId) {
  togglePinBtn.addEventListener('click', async () => {
    const pinned = card.dataset.pinned !== '1';
    const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned }),
    });
    if (res.ok) window.location.reload();
    else alert((await res.json().catch(() => ({}))).error || 'Không thể cập nhật.');
  });
}

const toggleStatusBtn = document.getElementById('toggleStatusBtn');
if (toggleStatusBtn && postId) {
  toggleStatusBtn.addEventListener('click', async () => {
    const status = card.dataset.status === 'published' ? 'draft' : 'published';
    const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) window.location.reload();
    else alert((await res.json().catch(() => ({}))).error || 'Không thể cập nhật.');
  });
}

const deletePostBtn = document.getElementById('deletePostBtn');
if (deletePostBtn && postId) {
  deletePostBtn.addEventListener('click', async () => {
    if (!window.confirm('Bạn chắc chắn muốn xóa bài viết này?')) return;
    const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
    if (res.ok) window.location.href = '/';
    else alert((await res.json().catch(() => ({}))).error || 'Không thể xóa.');
  });
}
