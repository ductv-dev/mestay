# Phát triển

## Môi trường

- Node 24 (`.nvmrc`), pnpm 11 (`packageManager` trong `package.json`), Docker.
- Postgres dev chạy bằng `docker-compose.yml` ở **cổng 5433** (5432 thường đã bị chiếm). Đổi bằng biến `POSTGRES_PORT`.
- pnpm 11 chặn script cài đặt mặc định; danh sách cho phép nằm ở `allowBuilds` trong `pnpm-workspace.yaml` (hiện chỉ `esbuild`).

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm db:up && pnpm db:migrate && pnpm db:seed
pnpm dev
```

Tài khoản dev lấy từ các biến `SEED_*` trong `apps/api/.env`.

## Kiểm tra trước khi xong việc

```bash
pnpm typecheck && pnpm test && pnpm build
```

CI (`.github/workflows/ci.yml`) chạy đúng ba lệnh này. Vitest kiểm tra ngày lưu trú, dữ liệu sửa nhân viên, quyền và giao dịch xóa phòng, iCal và mã lần lưu booking, giới hạn chờ API, lỗi mạng và việc chặn ghi khi mất mạng. Các test này không cần DB.

### Kiểm tra PWA

Service worker chỉ đăng ký trong bản build. Chạy `pnpm turbo run build --filter=@mestay/web` rồi `pnpm --filter @mestay/web preview` và mở địa chỉ localhost do Vite in ra. Dùng HTTPS khi thử trên điện thoại.

1. Trong DevTools → Application, kiểm tra manifest, các biểu tượng và `/sw.js` đã hoạt động.
2. Khi đang nhập booking, bật Offline. Màn hình mất kết nối phải che cả biểu mẫu. Bật mạng lại và kiểm tra dữ liệu được tải lại, không có yêu cầu ghi tự gửi đi.
3. Tải lại `/calendar` khi đang offline. Sau khi có mạng, app phải tự tải lại trang. Kiểm tra Cache Storage không chứa dữ liệu nghiệp vụ.
4. Đổi tòa khi mạng chậm. Các ô của tòa cũ phải biến mất. Kiểm tra lịch mỗi 30 giây, quyền mỗi 20 giây, nút **Làm mới**, kéo xuống từ đầu trang và mặc định ngày đến sau nửa đêm theo giờ Việt Nam.
5. Mở cùng booking ở hai máy. Sửa tên ở máy thứ nhất, lưu giá mới ở máy thứ hai. Khi quay về máy thứ nhất, bản nháp phải còn, nút lưu bị khóa và việc nạp bản mới cần xác nhận. Thu hồi quyền tòa và kiểm tra chi tiết cũ biến mất.
6. Trên dữ liệu thử, ngắt phản hồi sau khi API ghi xong. Kiểm tra chỉ có một yêu cầu ghi và một lần đối chiếu qua `GET /bookings/requests/:requestId`. Nếu API trả HTML 502, thông báo tiếng Việt phải hiện trên nút lưu.
7. Giả lập tệp JavaScript chính trả 503 và kiểm tra nút **Thử lại**. Đổi tên tệp trong `/version.json` của bản thử để kiểm tra thông báo cập nhật khi đang nhập liệu, trang phải giữ nguyên đến khi người dùng đồng ý tải lại.
8. Trong Network, mở lịch tất cả tòa và sửa booking. Mở lại cùng booking ngay sau khi đóng phải dùng cache. Lọc lịch theo một tòa rồi tạo booking. Ô **Tòa** chọn sẵn tòa đang lọc và vẫn cho đổi sang tòa khác có quyền vận hành. Đổi tòa phải xóa phòng cũ và ô **Phòng** chỉ hiện phòng của tòa mới. Gõ liên tục vào ô tìm kiếm và kiểm tra chỉ gửi một yêu cầu sau khi ngừng gõ 400 ms.
9. Khi sửa booking, tòa, phòng và nhân viên, kiểm tra nút **Lưu** bị khóa lúc mới mở và sau khi hoàn tác. Giả lập mạng chậm rồi bấm lưu liên tiếp, kiểm tra chỉ có một yêu cầu ghi, nút hiện vòng xoay và biểu mẫu giữ nguyên nội dung nếu API báo lỗi.

## Quy ước

**Ngôn ngữ**: giao diện, thông báo lỗi, comment: tiếng Việt. Tên biến, hàm, bảng, cột, route: tiếng Anh. Bảng/cột `snake_case`, thuộc tính TypeScript `camelCase` (khai báo tên cột tường minh trong `schema.ts`).

**Định dạng**: 2 dấu cách (`.editorconfig`), dấu nháy đơn, có dấu chấm phẩy. Chưa có ESLint/Prettier.

**API (NestJS)**
- Mỗi nghiệp vụ một thư mục: `*.module.ts`, `*.controller.ts`, `*.service.ts`. Đăng ký module trong `app.module.ts`.
- Controller mỏng: nhận `@TenantUserParam()`, validate bằng `new ZodPipe(schema)`, gọi service.
- Inject DB bằng `@Inject(DB) private readonly db: Database`.
- Mọi truy vấn: `eq(table.tenantId, user.tenantId)` + `this.access.propertyCondition(column, scope)`.
- Kiểm tra quyền trên một bản ghi: `access.assertProperty(user, id)` / `access.assertRoom(user, id)` (ném 404).
- Bọc insert/update có thể vi phạm ràng buộc trong `try { … } catch (e) { rethrowPgError(e, { unique: '…' }) }`.
- Kiểu response khai báo trong `packages/shared/src/types.ts`, service trả đúng kiểu đó.

**Web (React)**
- Mỗi màn hình một file trong `pages/`; component dùng lại trong `components/`; component shadcn trong `components/ui/` (thêm bằng `pnpm dlx shadcn@latest add <tên>` trong `apps/web`); component dùng chung của MeStay trong `components/common/`.
- Gọi API qua `api<T>()` trong `lib/api.ts`; query/mutation đặt trong `lib/queries.ts` với query key trong `keys`.
- Form tự quản lý state bằng `useState` (chưa dùng thư viện form). Lỗi trả về từ API có `issues[].path` để hiện dưới từng ô.
- Với thao tác ghi, `useActionMutation` chặn bấm lặp trong cùng một thao tác. Truyền `isPending` vào `ActionButton.loading` và `AppDialog.busy` để khóa nút và biểu mẫu khi gửi. Biểu mẫu sửa dùng `useFormChanged` hoặc so sánh `formSnapshot` với phiên bản gốc khi có đồng bộ nền.
- Tiền hiển thị bằng `formatVND`, nhập bằng `MoneyInput` (`moneyValue`/`moneyText` để đổi qua lại số). Ngày hiển thị bằng `formatDate` (`dd/MM/yyyy`).
- Chọn từ danh sách dùng `AppSelect` (`components/common/app-select.tsx`, Radix Select). Danh sách từ 9 mục trở lên tự có ô tìm kiếm không dấu (`matchesSearch` trong `lib/search.ts`, phím ↑/↓/Enter); chọn tòa dùng `PropertySelect`. Không dùng thẻ `<select>` gốc. Hỏi xác nhận dùng `useConfirm`, không dùng `window.confirm/prompt`.
- Mọi màn hình phải dùng được trên điện thoại (khoảng 375px): kiểm tra bằng chế độ mobile của trình duyệt trước khi báo xong.
- Import theo alias `@/` (trỏ tới `apps/web/src`).
- Style bằng Tailwind và biến màu của shadcn (`bg-primary`, `text-muted-foreground`…); gộp class bằng `cn()` trong `@/lib/utils`.

## Cách làm các việc thường gặp

### Thêm một trường vào booking
1. `packages/db/src/schema.ts`: thêm cột → `pnpm --filter @mestay/db build` → `pnpm db:generate` → `pnpm db:migrate`.
2. `packages/shared/src/schemas.ts`: thêm vào `bookingFields` (tạo) và `bookingUpdateSchema` (sửa; dùng `clearableText` nếu cho phép xóa).
3. `packages/shared/src/types.ts`: thêm vào `Booking`. Build lại shared.
4. `apps/api/src/bookings/bookings.service.ts`: thêm vào `bookingColumns` và tham số của `toBooking`.
5. `apps/web/src/components/BookingDialog.tsx`: thêm vào `FormState`, `emptyForm`, effect nạp booking, payload, và ô nhập.
6. `pnpm typecheck`.

### Thêm một endpoint
1. Schema input (nếu có) trong `shared/src/schemas.ts`, kiểu output trong `shared/src/types.ts`.
2. Method trong service + route trong controller, gắn `@Roles` nếu cần.
3. Hook trong `apps/web/src/lib/queries.ts`, dùng trong page.
4. Cập nhật [api.md](api.md).

### Thêm một trang web
Tạo file trong `pages/`, thêm `<Route>` trong `main.tsx`, thêm mục menu trong `components/Layout.tsx` (lọc theo vai trò nếu cần).

## Lỗi dễ mắc

- **Bật `clean` của tsup ở chế độ watch**: `pnpm dev` khởi động API cùng lúc với `tsup --watch`; nếu tsup xóa `dist/` lúc bắt đầu, API báo hàng loạt lỗi TS7016 *"Could not find a declaration file for module '@mestay/shared'"*. Vì vậy `tsup.config.ts` đặt `clean: !options.watch`.
- **Quên build lại `shared`/`db`** sau khi sửa → API/web vẫn dùng bản cũ trong `dist/`, typecheck báo thiếu trường.
- **Import `drizzle-orm` trực tiếp trong API**: API không khai báo package này; dùng re-export từ `@mestay/db`.
- **SQL thô trong `select()` một bảng**: Drizzle bỏ tiền tố tên bảng của cột, nên `${table.col}` trong subquery có thể trỏ nhầm bảng. Trong subquery hãy viết tên bảng và alias tường minh (xem `admin.controller.ts`).
- **`and()` của Drizzle không bọc ngoặc từng điều kiện**: điều kiện tự viết có `or` phải tự thêm ngoặc trong `sql\`(... or ...)\``.
- **`count(*)` trả chuỗi** trong SQL thô: ép `::int`. Hàm `count()` của Drizzle thì đã là `number`.
- **Trả `Date` ra API**: phải `.toISOString()`; kiểu trong `shared` là `string`.
- **Dùng `new Date()` để tính ngày lưu trú**: lệch múi giờ. Dùng `addDays`, `diffDays`, `todayIso` trong `shared/src/dates.ts`.
- **Truyền object mới mỗi lần render vào prop `defaults` của `BookingDialog`**: form bị reset liên tục; giữ nó trong state.
- **Đổi `ROLES`, `BOOKING_KINDS`, `RATE_MODES`… trong `shared/constants.ts`**: đây cũng là enum Postgres, phải sinh migration. Thêm kênh bán thì không cần: kênh là dữ liệu trong `sales_channels`.
- **Thay đổi dữ liệu nghiệp vụ mà không ghi nhật ký**: booking, phòng, tòa, nhân viên, kênh đều phải gọi `AuditService.log(tx, user, …)` trong cùng transaction.
- **Quên lọc `deleted_at`**: truy vấn booking tự viết phải dùng `occupying()` (còn chiếm phòng) hoặc `isNull(bookings.deletedAt)`. `BookingsService.query` đã tự ẩn booking đã xóa.
- **Ghi dữ liệu chỉ kiểm tra quyền đọc**: thao tác ghi phải gọi `assertRoom/assertProperty(…, 'write')` để chặn người chỉ được xem tòa.
- **Coi `check_out - check_in` là số đêm của mọi booking**: lượt thuê giờ có `check_out = check_in + 1` nhưng không bán đêm nào. Chỗ tính đêm phòng, doanh thu theo đêm, kín phòng hay khách đi hôm nay phải xét `bookings.hourly`. Kiểm tra phòng trống theo giờ thì so `tsrange(starts_at, blocked_until)` như `bookings_no_overlap_time`, không chỉ so ngày.
- **Thêm giá trị enum rồi dùng ngay trong cùng migration**: drizzle chạy mọi migration đang chờ trong một transaction, Postgres không cho dùng giá trị vừa `ALTER TYPE … ADD VALUE`. So qua `::text` như `properties_hourly_check` trong `0023_hourly_stays.sql`.
