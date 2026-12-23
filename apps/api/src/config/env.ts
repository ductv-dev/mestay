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
  R2_ACCOUNT_ID: z.string().regex(/^([a-f0-9]{32})?$/i).optional(),
  R2_BUCKET: z.string().regex(/^([a-z0-9][a-z0-9-]{1,61}[a-z0-9])?$/).optional(),
  R2_ACCESS_KEY_ID: z.string().trim().optional(),
  R2_SECRET_ACCESS_KEY: z.string().trim().optional(),
  LOCAL_IMAGE_DIR: z.string().optional(),
  // Deploy hook của project Cloudflare Pages landing: gọi khi gói trên trang Báo giá thay đổi. Để trống thì bỏ qua.
  LANDING_DEPLOY_HOOK_URL: z
    .string()
    .trim()
    .refine((value) => !value || /^https:\/\/\S+$/.test(value), 'LANDING_DEPLOY_HOOK_URL phải là URL https')
    .optional(),
}).refine((env) => {
  const values = [env.R2_ACCOUNT_ID, env.R2_BUCKET, env.R2_ACCESS_KEY_ID, env.R2_SECRET_ACCESS_KEY];
  return !values.some(Boolean) || values.every(Boolean);
}, 'Cần cấu hình đủ 4 biến R2 hoặc để trống cả 4');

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
