/**
 * Giờ địa phương của tòa: API dùng 'YYYY-MM-DDTHH:mm', cột timestamp (không múi giờ) đọc ra 'YYYY-MM-DD HH:mm:ss'.
 * Không đi qua Date, giống ngày lưu trú.
 */
export const fromDbLocal = (value: string) => value.slice(0, 16).replace(' ', 'T');
export const toDbLocal = (value: string) => `${value.replace('T', ' ')}:00`;
