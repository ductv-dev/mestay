import { BadRequestException, ForbiddenException, ServiceUnavailableException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { DbExecutor } from '@mestay/db';
import type { Resident } from '@mestay/shared';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthController } from '../auth/auth.controller';
import type { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards';
import { ROLES_KEY } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import type { Env } from '../config/env';
import { HomeController } from '../home/home.controller';
import { PropertiesController } from '../properties/properties.controller';
import { ImageStorage, normalizeImage } from './image-storage';
import { ImagesController } from './images.controller';
import { linkDocuments } from './links';

const user: TenantUser = { id: 'user', tenantId: 'tenant', role: 'staff', fullName: 'NV', ip: null, userAgent: null };

describe('Thiết lập Home', () => {
  it('chỉ cho phép xem phiên, thiết lập Home và xử lý logo trước khi hoàn tất', async () => {
    const verify = vi.fn().mockResolvedValue({ ...user, homePending: true });
    const guard = new JwtAuthGuard(new Reflector(), { verify } as unknown as AuthService);
    const route = (controller: unknown, handler: unknown) => guard.canActivate({
      getClass: () => controller, getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: 'Bearer token' } }) }),
    } as ExecutionContext);
    expect(Reflect.getMetadata(ROLES_KEY, HomeController)).toEqual(['owner']);
    await expect(route(AuthController, AuthController.prototype.me)).resolves.toBe(true);
    await expect(route(HomeController, HomeController.prototype.save)).resolves.toBe(true);
    await expect(route(ImagesController, ImagesController.prototype.upload)).resolves.toBe(true);
    await expect(route(PropertiesController, PropertiesController.prototype.create)).rejects.toThrow(ForbiddenException);
    verify.mockResolvedValue(user);
    await expect(route(PropertiesController, PropertiesController.prototype.create)).resolves.toBe(true);
  });
});

describe('Ảnh riêng tư', () => {
  afterEach(() => vi.restoreAllMocks());

  it('xác thực nội dung, xoay đúng hướng, thu nhỏ logo và bỏ EXIF', async () => {
    const input = await sharp({ create: { width: 1200, height: 600, channels: 3, background: 'red' } })
      .withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const meta = await sharp(await normalizeImage(input, true)).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 256, height: 512 });
    expect(meta.exif).toBeUndefined();
    for (const file of ['giả ảnh', '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>']) {
      await expect(normalizeImage(Buffer.from(file), false)).rejects.toThrow(BadRequestException);
    }
  });

  it('không ghi ra ổ đĩa khi production thiếu R2', () => {
    const storage = new ImageStorage({ NODE_ENV: 'production' } as Env);
    expect(() => storage.backend).toThrow(ServiceUnavailableException);
  });

  it('ký các lệnh đọc, ghi và xóa trên R2 mà không gửi tên khách', async () => {
    const requests: Request[] = [];
    const data = Buffer.from('webp');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (request) => {
      requests.push(request as Request);
      return new Response(data);
    });
    const storage = new ImageStorage({
      NODE_ENV: 'production', R2_ACCESS_KEY_ID: 'example', R2_SECRET_ACCESS_KEY: 'test',
      R2_ACCOUNT_ID: 'account', R2_BUCKET: 'private',
    } as Env);
    const image = { backend: storage.backend, tenantId: 'home', id: 'id' };
    await storage.put(image, data);
    expect(await storage.read(image)).toEqual(data);
    await storage.remove(image);
    expect(requests.map((r) => r.method)).toEqual(['PUT', 'GET', 'DELETE']);
    for (const request of requests) {
      expect(request.url).toBe('https://account.r2.cloudflarestorage.com/private/home/id.webp');
      expect(request.headers.get('authorization')).toContain('AWS4-HMAC-SHA256');
    }
  });

  it('chỉ chủ sửa logo, giấy tờ yêu cầu quyền vận hành kể cả khi chỉ mở xem', async () => {
    const db = { query: { privateImages: { findFirst: vi.fn().mockResolvedValue({
      state: 'linked', propertyId: 'property', kind: 'passport', bookingId: 'stay',
    }) } } };
    const access = { assertProperty: vi.fn().mockRejectedValue(new ForbiddenException()) };
    const storage = { read: vi.fn(), put: vi.fn() };
    const controller = new ImagesController(...[db, access, {}, storage] as unknown as ConstructorParameters<typeof ImagesController>);
    await expect(controller.upload(user, { kind: 'logo' })).rejects.toThrow(ForbiddenException);
    await expect(controller.upload(user, { kind: 'passport', propertyId: 'property' })).rejects.toThrow(ForbiddenException);
    await expect(controller.view(user, 'id')).rejects.toThrow(ForbiddenException);
    expect(access.assertProperty).toHaveBeenCalledTimes(2);
    expect(access.assertProperty).toHaveBeenCalledWith(user, 'property', 'write');
    expect(storage.read).not.toHaveBeenCalled();
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('chuyển ảnh visa sang lịch sử mà không xóa, không cho dùng trùng ảnh', async () => {
    const person: Resident = { name: 'A', type: 'foreign', registeredOn: null, registeredUntil: null,
      visaNumber: 'V1', visaExpiry: null, documents: { visa: 'previous', passport: 'passport' } };
    const stay = { id: 'stay', propertyId: 'property', residents: [person], checkOut: '2100-01-01' };
    const resident = { ...person, visaNumber: 'V2', documents: { passport: 'passport', visa: 'new' },
      visaHistory: [{ visaNumber: 'V1', visaExpiry: null, imageId: 'previous' }] };
    const db = { update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(), returning: vi.fn().mockResolvedValue([{ id: 'new' }]) };
    const tx = db as unknown as DbExecutor;
    expect(await linkDocuments(tx, user, { ...stay, residents: [resident] }, stay)).toBe(0);
    expect(db.set).toHaveBeenCalledExactlyOnceWith({ state: 'linked', bookingId: 'stay' });
    const duplicate = { ...resident, documents: person.documents };
    await expect(linkDocuments(tx, user, { ...stay, residents: [duplicate] }, stay)).rejects.toThrow(BadRequestException);
    expect(await linkDocuments(tx, user, { ...stay, residents: [] }, { ...stay, residents: [resident] })).toBe(3);
  });

  it('từ chối gắn trùng, đổi loại và dùng ảnh không thuộc bản nháp hợp lệ', async () => {
    const person: Resident = { name: 'A', type: 'vietnamese', registeredOn: null, registeredUntil: null,
      documents: { idFront: 'img' } };
    const stay = { id: 'stay', propertyId: 'property', residents: [person], checkOut: '2100-01-01' };
    const db = { update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(), returning: vi.fn().mockResolvedValue([]) };
    const tx = db as unknown as DbExecutor;
    await expect(linkDocuments(tx, user, { ...stay, residents: [person, person] })).rejects.toThrow(BadRequestException);
    await expect(linkDocuments(tx, user, {
      ...stay, residents: [{ ...person, documents: { idBack: 'img' } }],
    }, stay)).rejects.toThrow(BadRequestException);
    expect(db.update).not.toHaveBeenCalled();
    await expect(linkDocuments(tx, user, stay)).rejects.toThrow(BadRequestException);
    await linkDocuments(tx, user, { ...stay, residents: [] }, stay);
    expect(db.set).toHaveBeenLastCalledWith({ state: 'retired' });
  });
});
