// Chuẩn hóa giá trị ô Lark Base (Liên kết / Tra cứu / Người / Chọn trả về object hoặc mảng).

export function text(v) {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v).trim();
  if (Array.isArray(v)) {
    const joined = v.map(text).filter(Boolean);
    return joined.join(v.every((x) => x && typeof x === 'object' && x.text !== undefined) ? '' : ', ');
  }
  if (typeof v === 'object') {
    if (v.text !== undefined) return String(v.text).trim();
    if (v.name !== undefined) return String(v.name).trim();
    if (v.email !== undefined) return String(v.email).trim();
    if (v.value !== undefined) return text(v.value);
  }
  return '';
}

export function people(v) {
  if (v == null) return [];
  if (!Array.isArray(v)) {
    if (typeof v === 'object') {
      if (v.id || v.open_id || v.union_id || v.user_id) return [normalizePerson(v)];
      if (v.value !== undefined) return people(v.value);
    }
    return [];
  }
  const out = [];
  for (const item of v) {
    if (Array.isArray(item)) out.push(...people(item));
    else if (item && typeof item === 'object') {
      if (item.id || item.open_id || item.union_id || item.user_id) out.push(normalizePerson(item));
      else if (item.value !== undefined) out.push(...people(item.value));
    }
  }
  return out;
}

function normalizePerson(p) {
  return {
    id: String(p.open_id || p.id || '').trim(),
    unionId: String(p.union_id || '').trim(),
    userId: String(p.user_id || '').trim(),
    name: String(p.name || p.en_name || '').trim(),
    email: String(p.email || '').trim().toLowerCase(),
    avatar: String(p.avatar_url || p.avatar || '').trim(),
  };
}
