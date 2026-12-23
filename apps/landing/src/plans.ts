import type { Plan as TiltPlan } from '@/components/ui/pricing-plan-tilt';

/**
 * Gói hiện trên trang Báo giá, lấy từ API lúc build (`GET /public/plans`, xem `PublicPlan` trong @mestay/shared).
 * Landing là HTML tĩnh nên gói đổi thì phải build lại: API gọi deploy hook của Cloudflare Pages khi cần.
 *
 * - Chưa đặt `MESTAY_API_URL` (máy local, trước khi có API): không có gói, trang Báo giá giữ dạng liên hệ.
 * - Đã đặt mà không lấy được: build lỗi để Cloudflare giữ bản đang chạy, không lặng lẽ mất bảng giá.
 */
export interface LandingPlan {
  id: string;
  name: string;
  description: string | null;
  priceMonthly: number;
  /** Giá mỗi tháng khi trả theo năm; null là chỉ bán theo tháng. */
  priceYearlyMonthly: number | null;
  /** Gói đề xuất (nhiều nhất một gói). */
  isFeatured: boolean;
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
  const plans = (await res.json()) as Partial<LandingPlan>[];
  if (!Array.isArray(plans)) throw new Error(`Bảng giá từ ${url} không đúng định dạng`);
  // API bản cũ (deploy chưa xong) chưa có giá năm và gói đề xuất: coi như chỉ bán theo tháng.
  return plans.map((plan) => ({
    ...(plan as LandingPlan),
    id: plan.id ?? plan.name!,
    priceYearlyMonthly: plan.priceYearlyMonthly ?? null,
    isFeatured: plan.isFeatured ?? false,
  }));
}

export const plans = await load();

/** "Tối đa 3 tòa" hoặc "Không giới hạn tòa". */
export const limitText = (max: number | null, unit: string) =>
  max === null ? `Không giới hạn ${unit}` : `Tối đa ${new Intl.NumberFormat('vi-VN').format(max)} ${unit}`;

/** Có gói nào bán theo năm không: có thì hiện chọn tháng/năm và đổi câu giới thiệu. */
export const hasYearly = plans.some((plan) => plan.priceYearlyMonthly !== null && plan.priceMonthly > 0);

/** Dữ liệu cho thẻ gói (React): mô tả, giá và danh sách giới hạn. */
export const tiltPlans: TiltPlan[] = plans.map((plan) => ({
  id: plan.id,
  name: plan.name,
  tagline: plan.description,
  monthly: plan.priceMonthly,
  yearly: plan.priceYearlyMonthly,
  popular: plan.isFeatured,
  features: [
    limitText(plan.maxProperties, 'tòa'),
    limitText(plan.maxRooms, 'phòng đang bán'),
    limitText(plan.maxUsers, 'tài khoản'),
    'Đủ mọi tính năng',
  ],
}));

/** Gói chọn sẵn khi mở trang: gói đề xuất. */
export const featuredPlanId = plans.find((plan) => plan.isFeatured)?.id;
