/**
 * Gói hiện trên trang Báo giá, lấy từ API lúc build (`GET /public/plans`, xem `PublicPlan` trong @mestay/shared).
 * Landing là HTML tĩnh nên gói đổi thì phải build lại: API gọi deploy hook của Cloudflare Pages khi cần.
 *
 * - Chưa đặt `MESTAY_API_URL` (máy local, trước khi có API): không có gói, trang Báo giá giữ dạng liên hệ.
 * - Đã đặt mà không lấy được: build lỗi để Cloudflare giữ bản đang chạy, không lặng lẽ mất bảng giá.
 */
export interface LandingPlan {
  name: string;
  description: string | null;
  priceMonthly: number;
  maxProperties: number | null;
  maxRooms: number | null;
  maxUsers: number | null;
}

const apiUrl = (import.meta.env.MESTAY_API_URL ?? '').trim().replace(/\/+$/, '');

async function load(): Promise<LandingPlan[]> {
  if (!apiUrl) return [];
  const url = `${apiUrl}/public/plans`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch((e: unknown) => {
    throw new Error(`Không lấy được bảng giá từ ${url}: ${e instanceof Error ? e.message : String(e)}`);
  });
  if (!res.ok) throw new Error(`Không lấy được bảng giá từ ${url}: HTTP ${res.status}`);
  const plans = (await res.json()) as LandingPlan[];
  if (!Array.isArray(plans)) throw new Error(`Bảng giá từ ${url} không đúng định dạng`);
  return plans;
}

export const plans = await load();

export const priceText = (price: number) => (price === 0 ? 'Miễn phí' : `${new Intl.NumberFormat('vi-VN').format(price)} đ`);

/** "Tối đa 3 tòa" hoặc "Không giới hạn tòa". */
export const limitText = (max: number | null, unit: string) =>
  max === null ? `Không giới hạn ${unit}` : `Tối đa ${new Intl.NumberFormat('vi-VN').format(max)} ${unit}`;
