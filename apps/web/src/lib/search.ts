/** Chữ để so khi tìm: bỏ dấu, đ → d, không phân biệt hoa thường, gộp khoảng trắng. */
export function foldText(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mọi từ đã gõ đều có trong nhãn ("my khe" tìm được "NM Home Mỹ Khê"). */
export function matchesSearch(label: string, query: string) {
  const words = foldText(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const text = foldText(label);
  return words.every((word) => text.includes(word));
}
