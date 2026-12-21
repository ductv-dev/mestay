import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { privateImages } from '@mestay/db';
import { IMAGE_MAX_SIDE, MAX_IMAGE_PIXELS } from '@mestay/shared';
import { BadRequestException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AwsClient } from 'aws4fetch';
import sharp from 'sharp';
import { ENV, type Env } from '../config/env';

type Image = Pick<typeof privateImages.$inferSelect, 'backend' | 'tenantId' | 'id'>;

export async function normalizeImage(buffer: Buffer, logo: boolean) {
  try {
    // Chỉ giải mã ảnh tĩnh. Mã hóa lại để loại EXIF (kể cả tọa độ GPS) và tên tệp gốc.
    const image = sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'warning' });
    const meta = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format) || (meta.pages ?? 1) !== 1) throw new Error();
    const side = logo ? IMAGE_MAX_SIDE.logo : IMAGE_MAX_SIDE.document;
    return await image.rotate().resize(side, side, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 }).toBuffer();
  } catch {
    throw new BadRequestException('Chọn ảnh JPG, PNG hoặc WebP tĩnh hợp lệ, tối đa 36 megapixel.');
  }
}

@Injectable()
export class ImageStorage {
  private readonly client?: AwsClient;
  private readonly directory: string;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.directory = resolve(env.LOCAL_IMAGE_DIR || resolve(__dirname, '../../.private-images'));
    if (env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY) {
      this.client = new AwsClient({
        accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY,
        service: 's3', region: 'auto', retries: 1,
      });
    }
  }

  get backend(): Image['backend'] {
    if (this.client) return 'r2';
    if (this.env.NODE_ENV !== 'production') return 'local';
    throw new ServiceUnavailableException('Chưa cấu hình kho ảnh riêng tư');
  }

  private async request(image: Image, method: 'GET' | 'PUT' | 'DELETE', data?: Buffer) {
    const key = image.tenantId + '/' + image.id + '.webp';
    try {
      if (image.backend === 'local' && this.env.NODE_ENV !== 'production') {
        const file = resolve(this.directory, key);
        if (method === 'GET') return await readFile(file);
        if (method === 'DELETE') await rm(file, { force: true });
        if (data) {
          await mkdir(resolve(this.directory, image.tenantId), { recursive: true, mode: 0o700 });
          await writeFile(file, data, { mode: 0o600, flag: 'wx' });
        }
        return;
      }
      if (!this.client || image.backend !== 'r2') throw new Error();
      const url = `https://${this.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${this.env.R2_BUCKET}/${key}`;
      const response = await this.client.fetch(url, {
        method, signal: AbortSignal.timeout(12_000), redirect: 'error',
        ...(data && { body: new Uint8Array(data), headers: { 'Content-Type': 'image/webp' } }),
      });
      if (!response.ok) throw new Error();
      if (method === 'GET') return Buffer.from(await response.arrayBuffer());
    } catch {
      throw new ServiceUnavailableException('Không truy cập được kho ảnh riêng tư');
    }
  }

  put(image: Image, data: Buffer) { return this.request(image, 'PUT', data); }
  remove(image: Image) { return this.request(image, 'DELETE'); }
  async read(image: Image) { return (await this.request(image, 'GET'))!; }
}
