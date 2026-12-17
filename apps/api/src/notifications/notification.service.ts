import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env';

/** Gửi cảnh báo cho quản lý. Hiện hỗ trợ Telegram; chưa cấu hình thì chỉ ghi log. */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  async alert(text: string): Promise<void> {
    const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chatId } = this.env;
    if (!token || !chatId) {
      this.logger.warn(`[chưa cấu hình Telegram] ${text}`);
      return;
    }
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) this.logger.error(`Gửi Telegram lỗi ${res.status}: ${await res.text()}`);
    } catch (e) {
      this.logger.error(`Gửi Telegram lỗi: ${(e as Error).message}`);
    }
  }
}
