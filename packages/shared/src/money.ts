/**
 * Đọc số tiền nhân viên gõ nhanh, trả về số nguyên VND hoặc null nếu không hiểu.
 *
 *   "2tr5" → 2.500.000      "2tr" → 2.000.000     "1tr250" → 1.250.000
 *   "2,5tr" / "2.5 triệu" → 2.500.000
 *   "850k" → 850.000        "1k5" → 1.500
 *   "1.500.000" / "1,500,000" / "1500000" → 1.500.000
 */
export function parseMoneyInput(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, '').replace(/đ$|vnd$|₫$/, '');
  if (!s) return null;

  const unit = s.match(/^(\d+)(?:[.,](\d+))?(tr|triệu|trieu|m|k|nghìn|nghin|ngàn|ngan)(\d*)$/);
  if (unit) {
    const [, whole, decimal, word, trailing] = unit;
    if (decimal && trailing) return null; // "2.5tr5" không hợp lệ
    const multiplier = ['k', 'nghìn', 'nghin', 'ngàn', 'ngan'].includes(word!) ? 1_000 : 1_000_000;
    // Chữ số sau đơn vị là phần lẻ: "2tr5" = 2,5 triệu; "1tr250" = 1,25 triệu.
    const fraction = decimal ?? trailing ?? '';
    const digits = String(multiplier).length - 1;
    if (fraction.length > digits) return null;
    return Number(whole) * multiplier + Number(fraction.padEnd(digits, '0') || 0);
  }

  // Chỉ có số và dấu phân cách hàng nghìn.
  if (/^\d{1,3}([.,]\d{3})+$/.test(s) || /^\d+$/.test(s)) return Number(s.replace(/[.,]/g, ''));
  return null;
}
