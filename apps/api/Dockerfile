# Build từ thư mục gốc monorepo:  docker build -f apps/api/Dockerfile -t mestay-api .
FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --filter "@mestay/api..."
RUN pnpm turbo run build --filter=@mestay/api
# Gom app + các package nội bộ (shared, db kèm migration) + dependency production vào /out
RUN pnpm --filter @mestay/api deploy --legacy --prod /out

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3000
# Migration chạy riêng trước khi deploy (Railway pre-deploy command):
#   node node_modules/@mestay/db/dist/migrate.js
CMD ["node", "dist/main.js"]
