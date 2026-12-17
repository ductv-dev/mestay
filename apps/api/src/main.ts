import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

// Dev: đọc apps/api/.env. Production (Railway): biến môi trường được cấp sẵn.
if (existsSync('.env')) process.loadEnvFile('.env');

async function bootstrap() {
  // Import sau khi nạp .env để cấu hình đọc đúng giá trị.
  const { AppModule } = await import('./app.module');
  const { ENV } = await import('./config/env');

  const app = await NestFactory.create(AppModule);
  const env = app.get<import('./config/env').Env>(ENV);

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: env.WEB_ORIGIN.split(',').map((s) => s.trim()),
    credentials: false,
  });
  app.enableShutdownHooks();
  // Railway / reverse proxy đứng trước app.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  await app.listen(env.PORT, '0.0.0.0');
  Logger.log(`API chạy tại http://localhost:${env.PORT}/api`, 'Bootstrap');
}

void bootstrap();
