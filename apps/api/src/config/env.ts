import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'Thiếu DATABASE_URL'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET tối thiểu 32 ký tự'),
  JWT_EXPIRES_IN_HOURS: z.coerce.number().int().positive().default(168),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_API_URL: z.url().default('http://localhost:3000'),
  // Tạm tắt: booking OTA đang nhập tay. Bật lại khi dùng đồng bộ iCal.
  ICAL_SYNC_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  ICAL_SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(5),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

/** Token để inject cấu hình đã kiểm tra. */
export const ENV = Symbol('ENV');

export function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('Cấu hình môi trường không hợp lệ:\n' + z.prettifyError(result.error));
    process.exit(1);
  }
  const env = result.data;
  return { ...env, PUBLIC_API_URL: env.PUBLIC_API_URL.replace(/\/+$/, '') };
}
