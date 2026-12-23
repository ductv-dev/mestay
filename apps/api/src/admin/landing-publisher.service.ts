import { onLanding } from '@mestay/shared';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ENV, type Env } from '../config/env';

/** Chờ thêm một lúc sau lần lưu cuối để sửa nhiều gói liền nhau chỉ build landing một lần. */
export const LANDING_REBUILD_DELAY_MS = 30_000;

type LandingFields = { isActive: boolean; showOnLanding: boolean };

/** Lần lưu có làm trang Báo giá đổi không: gói đang hiện hoặc sẽ hiện, và có trường nào thay đổi. */
export function affectsLanding(before: LandingFields | null, after: LandingFields, changed: boolean) {
  return changed && ((before !== null && onLanding(before)) || onLanding(after));
}

/**
 * Landing là HTML tĩnh, lấy danh sách gói lúc build. Khi gói trên landing đổi, gọi deploy hook của
 * Cloudflare Pages (`LANDING_DEPLOY_HOOK_URL`) để build lại. Chưa cấu hình thì landing đổi ở lần deploy sau.
 */
@Injectable()
export class LandingPublisher implements OnModuleDestroy {
  private readonly logger = new Logger(LandingPublisher.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(@Inject(ENV) private readonly env: Env) {}

  get enabled() {
    return Boolean(this.env.LANDING_DEPLOY_HOOK_URL);
  }

  /** Hẹn build lại landing; gọi nhiều lần trong lúc chờ chỉ build một lần. */
  schedule() {
    if (!this.enabled) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.trigger();
    }, LANDING_REBUILD_DELAY_MS);
    this.timer.unref?.();
  }

  private async trigger() {
    try {
      const res = await fetch(this.env.LANDING_DEPLOY_HOOK_URL!, { method: 'POST', signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.logger.log('Đã yêu cầu build lại landing để cập nhật bảng giá');
    } catch (e) {
      this.logger.error(`Không gọi được deploy hook của landing: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  onModuleDestroy() {
    if (this.timer) clearTimeout(this.timer);
  }
}
