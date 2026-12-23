# AGENTS.md: hướng dẫn cho trợ lý AI và lập trình viên

File này là **điểm vào chung** cho mọi công cụ AI (Claude Code, Cursor, Codex, Copilot, Gemini…) và người mới vào dự án. Đọc hết file này trước khi sửa code; chi tiết nằm trong [`docs/`](docs/README.md).

## Dự án là gì

**MeStay** là phần mềm quản lý lịch phòng (PMS) kiêm gom booking (channel manager) cho chủ đầu tư nhiều tòa/homestay ở Đà Nẵng.

- Khách hàng đầu tiên: **NM Home**, 10 tòa, khoảng 80 phòng, bán trên Airbnb, Booking.com, Agoda.
- Mục tiêu: gom mọi booking về một lịch, **chống overbooking**, thống kê doanh thu.
- Kiến trúc **multi-tenant** để sau này bán cho chủ đầu tư khác.
- Tên miền: `mestay.io.vn` (landing page: `mestay.io.vn`, app: `app.mestay.io.vn`, API: `api.mestay.io.vn`).
- **Hiện tại booking từ OTA được lễ tân nhập tay.** Đồng bộ iCal đã viết sẵn nhưng đang tắt ([quyết định](docs/decisions.md)).

## Công nghệ

| Phần | Công nghệ |
|---|---|
| Monorepo | pnpm 11 workspaces + Turborepo, Node 24, TypeScript ~5.9 |
| API (`apps/api`) | NestJS 11 (CommonJS), JWT, zod |
| Database (`packages/db`) | PostgreSQL 17, Drizzle ORM 0.45 + drizzle-kit, driver `postgres` (postgres.js) |
| Dùng chung (`packages/shared`) | zod 4 schema, hằng số, kiểu dữ liệu API, hàm xử lý ngày |
| Web (`apps/web`) | React 19, Vite 7, React Router 7, TanStack Query 5, Tailwind CSS 4, shadcn/ui (Radix), lucide-react, sonner |
| Landing (`apps/landing`) | Astro 5 (HTML tĩnh), Tailwind CSS 4; riêng bảng giá là đảo React 19 + framer-motion (`client:visible`) |
| Test | Vitest 3 |
| Hạ tầng | API + Postgres trên Railway (Singapore), web trên Cloudflare Pages, DNS Cloudflare |

Phiên bản được **cố ý giữ** ở NestJS 11, TypeScript 5.9, Vite 7 (không lên NestJS 12 ESM / TS 7). Không tự nâng major khi chưa được yêu cầu.

## Cấu trúc

```
apps/api/src/        Module NestJS theo nghiệp vụ: auth, channels, properties, rooms, bookings,
                     calendar, reports, users, admin, ical, notifications; common/ (guard, pipe, phân quyền, nhật ký)
apps/web/src/        pages/ (mỗi màn hình một file), components/ (ui/ là bộ component cơ bản),
                     lib/ (api client, auth, query hooks, format, feature flag)
apps/landing/src/    Trang giới thiệu mestay.io.vn: pages/, components/ (mỗi section một file; ui/ là component React kiểu shadcn),
                     config.ts (liên hệ, link app), plans.ts (bảng giá lấy từ API lúc build)
packages/shared/src/ constants.ts, schemas.ts (zod), types.ts (kiểu response), dates.ts
packages/db/src/     schema.ts (Drizzle), client.ts, migrate.ts, seed.ts
packages/db/drizzle/ Migration SQL (sinh tự động + viết tay)
docs/                Tài liệu chi tiết
```

## Lệnh thường dùng

```bash
pnpm install
pnpm db:up && pnpm db:migrate && pnpm db:seed   # Postgres local ở cổng 5433
pnpm dev                                         # API :3000/api, web :5173, landing :4321
pnpm typecheck && pnpm test && pnpm build        # chạy trước khi báo xong việc
pnpm db:generate                                 # sau khi sửa packages/db/src/schema.ts
```

Cần `apps/api/.env` (chép từ `.env.example`). Không commit file `.env`.

## Quy tắc bắt buộc

1. **Mọi truy vấn nghiệp vụ phải lọc theo `tenantId`** của người dùng, và theo phạm vi tòa (`AccessService.propertyScope` / `propertyCondition`). Quản lý và lễ tân chỉ thấy các tòa được gán. Xem [docs/business-rules.md](docs/business-rules.md#phân-quyền).
2. **Không bỏ ràng buộc chống trùng lịch** `bookings_no_overlap` (EXCLUDE USING gist). Lỗi `23P01` phải được đổi thành HTTP 409 qua `rethrowPgError`. Booking không có trạng thái; hủy = xóa mềm, booking đã xóa không chiếm phòng: truy vấn tự viết dùng `occupying()`.
3. **Ngày lưu trú là chuỗi `YYYY-MM-DD`**, khoảng `[checkIn, checkOut)`. Không dùng `Date` cho ngày lưu trú. "Hôm nay" tính theo `Asia/Ho_Chi_Minh` (`todayIso()`).
4. **Tiền là số nguyên VND** (`numeric(14,0)`, đọc ra là `number`).
5. **Validate bằng zod schema trong `@mestay/shared`**, dùng chung cho API (`ZodPipe`) và web. Thêm trường mới thì sửa cả `schemas.ts` và `types.ts`.
6. **API import toán tử Drizzle từ `@mestay/db`** (`eq`, `and`, `sql`…), không import thẳng `drizzle-orm`.
7. **Mọi route mặc định cần đăng nhập** (guard toàn cục). Route công khai dùng `@Public()`, giới hạn vai trò dùng `@Roles(...)`.
8. **Timestamp trả về API phải là chuỗi ISO** (`.toISOString()`); cột timestamp trong Drizzle dùng `mode: 'date'`.
9. **Sửa `packages/shared` hoặc `packages/db` thì phải build lại** (`pnpm --filter @mestay/shared build`); API và web đọc từ `dist/`. `pnpm dev` đã tự watch.
10. **Giao diện và thông báo lỗi bằng tiếng Việt**; tên biến, hàm, bảng bằng tiếng Anh; comment tiếng Việt.
11. **Mọi thay đổi dữ liệu nghiệp vụ ghi nhật ký** qua `AuditService.log(tx, user, …)` trong cùng transaction. Booking không xóa hẳn (xóa mềm `deleted_at`); thao tác ghi kiểm tra quyền `'write'` để chặn người chỉ được xem tòa.
12. **Giao diện dùng shadcn/ui và phải dùng được trên điện thoại** (lễ tân làm việc trên điện thoại). Component trong `components/ui/`, component dùng chung trong `components/common/`.

Các lỗi dễ mắc khác: [docs/development.md](docs/development.md#lỗi-dễ-mắc).

## Tài liệu chi tiết

| File | Nội dung |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Kiến trúc, luồng request, các package phụ thuộc nhau thế nào |
| [docs/data-model.md](docs/data-model.md) | Bảng, quan hệ, ràng buộc, migration |
| [docs/business-rules.md](docs/business-rules.md) | Nghiệp vụ: booking, chống overbooking, doanh thu, phân quyền, iCal |
| [docs/api.md](docs/api.md) | Danh sách endpoint |
| [docs/development.md](docs/development.md) | Quy ước code, cách thêm tính năng, lỗi dễ mắc |
| [docs/deployment.md](docs/deployment.md) | Biến môi trường, deploy Railway + Cloudflare, sao lưu |
| [docs/decisions.md](docs/decisions.md) | Các quyết định đã chốt và lý do |
| [docs/requirements.md](docs/requirements.md) | Phân tích yêu cầu chức năng/phi chức năng (**nháp, chưa chốt**: không coi là nghiệp vụ đã có) |
| [docs/db-design.md](docs/db-design.md) | Thiết kế database v2 và lý do từng quyết định (đã áp dụng; mô tả bảng hiện tại ở data-model.md) |
| [docs/glossary.md](docs/glossary.md) | Thuật ngữ Việt ↔ Anh ↔ tên trong code |

**Khi thay đổi code làm tài liệu sai, sửa tài liệu trong cùng lần thay đổi.**
