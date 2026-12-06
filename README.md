# sample-astro-nest

App mẫu Astro 7 + React 19 (frontend tĩnh), NestJS 12 (API + phục vụ `web/dist`), Prisma 7 + Postgres, chạy trên [Embra](https://embra.cloud). Dùng cho [Bắt đầu nhanh](https://docs.embra.cloud/bat-dau/bat-dau-nhanh/) và trang [Monorepo](https://docs.embra.cloud/huong-dan/monorepo/).

Những điều app phải theo để chạy trên Embra:

1. **Một service.** Nest phục vụ frontend đã build qua `@nestjs/serve-static`; Embra chạy một app mỗi environment.
2. **Không chạy migration lúc khởi động.** Không `prisma migrate deploy` trong lệnh start, không `synchronize: true`. Role của app không có quyền DDL.
3. **Migration là file SQL** trong `migrations/` (`0001_….sql`, `0002_….sql`), Embra áp qua gate. Sinh bằng Prisma:
   `npx prisma migrate diff --from-schema <schema cũ> --to-schema prisma/schema.prisma --script > migrations/000N_ten.sql`
   (lần đầu dùng `--from-empty`). Dòng `CREATE SCHEMA IF NOT EXISTS "public";` Prisma tự thêm được gate chấp nhận.
4. **Frontend là package riêng** (`web/package.json`): Astro 7 cần `cookie` 2.x, Express 5 trong Nest kéo `cookie` 0.7; chung một package thì `astro build` lỗi.
5. **TypeScript 6 cho Nest** (Nest CLI 12 chưa chạy với TypeScript 7.0).
6. **Prisma 7 + `@prisma/adapter-pg`**: không tải engine lúc build. Prisma 6 cần máy build cho phép tải `binaries.prisma.sh`.
7. `/healthz` trả 200 và chạm DB; app đọc `DATABASE_URL`, nghe `PORT` (mặc định 3000).

## Trang Database (demo)

Trang chủ đọc trực tiếp Postgres của environment qua `GET /api/db` (`src/db.controller.ts`):

- **Release:** `EMBRA_GIT_SHA` do Embra đặt, giờ process khởi động, Node.
- **Postgres:** phiên bản, database, role đang dùng (`app_runtime`), dung lượng DB.
- **Migration:** mọi file trong `migrations/` của release đang chạy, sha256, và từng object file đó tạo ra (table, column, index, constraint) có thật trong DB hay không. Role của app không đọc được sổ migration của Embra (`embra_internal`), nên trang kiểm bằng catalog Postgres thay vì đọc sổ.
- **Table:** schema `public`, số cột, số dòng đếm chính xác, dung lượng.

Trang tự làm mới mỗi 10 giây; thêm note thì số dòng `notes` tăng.

## Demo migration

1. Mở trang app, chỉ cho người xem số migration và số cột của table.
2. Thêm file migration mới vào `migrations/` (ví dụ đã làm: `0002_notes_pinned.sql` thêm cột `notes.pinned`), commit, push.
3. Trên Embra: build xong, plan hiện migration `0002_notes_pinned.sql` loại A; production chờ owner duyệt.
4. Duyệt. Sau khi deploy healthy, trang app (tự làm mới) hiện số migration tăng, release mới, object mới có chấm xanh.

Muốn diễn lại thì phải tạo environment mới hoặc viết migration khác: migration đã áp không gỡ được bằng cách xoá file.

## Demo migration lớp C

`demo/0003_notes_pinned_index.sql` tạo index trên bảng `notes` đã có. Gate xếp lớp C (chặn ghi lúc tạo index), khác `0002` lớp A.

```bash
git mv demo/0003_notes_pinned_index.sql migrations/ && git commit -m "Index pinned notes (migration 0003)" && git push
```

Plan hiện "lớp nặng nhất C", migration chạy thử trên bản sao; duyệt xong trang app hiện thêm một migration, bấm vào thấy index `notes_pinned_created_at_idx` có chấm xanh.
