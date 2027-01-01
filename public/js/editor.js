// Khung soạn thảo Markdown hiển thị ảnh thật thay cho ![mô tả](đường dẫn).
// Nội dung gốc vẫn là Markdown, luôn được đồng bộ vào <textarea id="content">.
const IMAGE_RE = /!\[([^\]]*)\]\(((?:\/(?!\/)|https?:\/\/)[^)\s]+)\)/g;

const escapeAttr = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const imageHtml = (md, alt, src) => `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" data-md="${escapeAttr(md)}" />`;

function toHtml(markdown) {
  let html = '';
  let last = 0;
  for (const m of markdown.matchAll(IMAGE_RE)) {
    html += escapeAttr(markdown.slice(last, m.index)) + imageHtml(m[0], m[1], m[2]);
    last = m.index + m[0].length;
  }
  return (html + escapeAttr(markdown.slice(last))).replaceAll('\n', '<br>');
}

function toMarkdown(root) {
  let out = '';
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) out += child.data.replaceAll('\u00a0', ' ');
      else if (child.nodeName === 'BR') out += '\n';
      else if (child.nodeName === 'IMG') out += child.dataset.md || '';
      else if (child.nodeType === Node.ELEMENT_NODE) {
        const block = /^(DIV|P)$/.test(child.nodeName);
        if (block && out && !out.endsWith('\n')) out += '\n';
        walk(child);
        if (block && !out.endsWith('\n')) out += '\n';
      }
    }
  };
  walk(root);
  return out;
}

export function createEditor(el, textarea, onImageFile) {
  let range = null; // vị trí con trỏ gần nhất, dùng khi bấm nút Chèn ảnh
  const sync = () => {
    textarea.value = toMarkdown(el);
    el.classList.toggle('is-empty', !textarea.value.trim());
  };
  const insertHtml = (html) => document.execCommand('insertHTML', false, html);
  const inside = (r) => r && el.contains(r.commonAncestorContainer);

  const focusAtCursor = () => {
    el.focus();
    const sel = window.getSelection();
    if (!inside(range)) {
      range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
  };

  el.innerHTML = toHtml(textarea.value.replaceAll('\r\n', '\n'));
  sync();

  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel.rangeCount && inside(sel.getRangeAt(0))) range = sel.getRangeAt(0).cloneRange();
  });
  el.addEventListener('input', sync);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      document.execCommand('insertLineBreak');
    } else if ((e.ctrlKey || e.metaKey) && /^[biu]$/i.test(e.key)) {
      e.preventDefault(); // định dạng bằng Markdown, không dùng HTML
    }
  });
  el.addEventListener('click', (e) => {
    if (e.target.nodeName === 'IMG') {
      const r = document.createRange();
      r.selectNode(e.target);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    }
  });

  // Sao chép / cắt ra Markdown để dán lại vẫn giữ được ảnh
  for (const type of ['copy', 'cut']) {
    el.addEventListener(type, (e) => {
      const sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', toMarkdown(sel.getRangeAt(0).cloneContents()));
      if (type === 'cut') document.execCommand('delete');
    });
  }
  el.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (text) insertHtml(toHtml(text.replaceAll('\r\n', '\n')));
    else if (file) onImageFile(file);
  });
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener('dragover', (e) => e.preventDefault());
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
    if (file) onImageFile(file);
  });

  return {
    insertImage(src, alt) {
      focusAtCursor();
      const md = `![${alt}](${src})`;
      insertHtml(`<br><br>${imageHtml(md, alt, src)}`);
      document.execCommand('insertLineBreak');
      document.execCommand('insertLineBreak');
      sync();
    },
    focus: () => el.focus(),
  };
}
