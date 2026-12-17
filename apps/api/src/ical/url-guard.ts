import { BadRequestException } from '@nestjs/common';

/**
 * Chặn link iCal trỏ vào mạng nội bộ (tránh SSRF). Chỉ là lớp bảo vệ cơ bản theo tên host.
 */
export function assertPublicIcalUrl(raw: string): void {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BadRequestException('Link iCal không hợp lệ');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new BadRequestException('Link iCal phải là http(s)');
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const blocked =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^0\./.test(host) ||
    host === '::1' ||
    /^f[cd][0-9a-f]{2}:/.test(host) ||
    /^fe80:/.test(host);
  if (blocked) throw new BadRequestException('Link iCal phải là địa chỉ công khai của kênh bán');
}
